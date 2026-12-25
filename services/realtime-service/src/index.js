import {
  ErrorHandler,
  SOCKET,
  USER_SESSION_MS,
  createEventBus,
  createLogger,
  createRedis,
  createService,
  createServiceClient,
  createSessions,
  serviceUrls,
} from "@talksy/shared";
import { createAdapter } from "@socket.io/redis-adapter";
import { Server } from "socket.io";
import { createDomainHandlers, sessionRoom, userRoom } from "./domainEvents.js";
import { createMemberLookup } from "./members.js";
import { createPresence } from "./presence.js";

const logger = createLogger("realtime-service");
const bus = createEventBus(logger);
const { server, start } = createService({
  name: "realtime-service",
  port: 4005,
  logger,
  checks: { redis: bus.isReady },
});

// The adapter lets several replicas of this service act as one.
const pub = createRedis();
const sub = createRedis();
[pub, sub].forEach((client) =>
  client.on("error", (err) => logger.error(`Redis adapter: ${err.message}`))
);

// CORS and origin checks happen in the gateway.
const io = new Server(server, {
  adapter: createAdapter(pub, sub),
  maxHttpBufferSize: 100_000,
});
const sessions = createSessions(bus.redis, "user", USER_SESSION_MS);
const presence = createPresence(bus.redis, io);
const members = createMemberLookup(bus.redis);
const messageService = createServiceClient("Message service", serviceUrls.message());

// Online status only goes to people who share a chat with the user.
const announce = async (userId, online) => {
  const contacts = await members.contacts(userId);
  if (contacts.length)
    io.to(contacts.map(userRoom)).emit(SOCKET.PRESENCE, { userId, online });
};

// At most 30 messages in 10 seconds per user, over all their devices.
const assertMessageRate = async (userId) => {
  const key = `talksy:message-rate:${userId}:${Math.floor(Date.now() / 10_000)}`;
  const [[, count]] = await bus.redis.multi().incr(key).expire(key, 20).exec();
  if (count > 30)
    throw new ErrorHandler("You are sending messages too fast", 429);
};

io.use(async (socket, next) => {
  try {
    const session = await sessions.read(socket.request.headers.cookie);
    if (!session) return next(new Error("Please login to access this route"));
    socket.userId = session.owner;
    socket.sessionId = session.id;
    next();
  } catch {
    next(new Error("Service unavailable, please try again"));
  }
});

io.on("connection", (socket) => {
  const { userId } = socket;
  // One room per user, so every open tab and device gets the events.
  socket.join([userRoom(userId), sessionRoom(socket.sessionId)]);

  // The session may have ended between the login check and the join above.
  sessions
    .read(socket.request.headers.cookie)
    .then((session) => session || socket.disconnect(true))
    .catch(() => socket.disconnect(true));

  // A bad payload or a service that is down must not crash the process.
  const on = (event, handler) =>
    socket.on(event, async (...args) => {
      try {
        await handler(...args);
      } catch (err) {
        logger.error(`${event} from ${userId}: ${err.message}`);
      }
    });

  presence
    .touch(userId)
    .then(() => announce(userId, true))
    .catch((err) => logger.error(`Presence: ${err.message}`));

  on(SOCKET.NEW_MESSAGE, async ({ chatId, message } = {}, ack) => {
    const reply = typeof ack === "function" ? ack : () => {};
    try {
      await assertMessageRate(userId);
      // message-service checks membership, saves it and publishes the event
      // that comes back to us in domainEvents.js.
      await messageService.post("/internal/messages", {
        chatId,
        senderId: userId,
        content: message,
      });
      reply({ success: true });
    } catch (err) {
      reply({ success: false, message: err.message });
      throw err;
    }
  });

  // The member list comes from chat-service, not from the browser, so nobody
  // can send events to chats they are not in.
  const relayTyping = (event) =>
    on(event, async ({ chatId } = {}) => {
      if (!chatId) return;
      const ids = await members.get(chatId);
      if (!ids.includes(userId)) return;
      const others = ids.filter((id) => id !== userId);
      if (others.length) socket.to(others.map(userRoom)).emit(event, { chatId });
    });
  relayTyping(SOCKET.START_TYPING);
  relayTyping(SOCKET.STOP_TYPING);

  on(SOCKET.GET_ONLINE_USERS, async () => {
    const [online, contacts] = await Promise.all([
      presence.list(),
      members.contacts(userId),
    ]);
    const visible = new Set(contacts);
    socket.emit(SOCKET.ONLINE_USERS, online.filter((id) => visible.has(id)));
  });

  on("disconnect", async () => {
    // Still online if another tab or device is connected.
    const others = await io.in(userRoom(userId)).fetchSockets();
    if (others.length) return;
    await presence.remove(userId);
    await announce(userId, false);
  });
});

await bus.subscribe("realtime-service", createDomainHandlers(io, members));
start(async () => {
  presence.stop();
  io.disconnectSockets(true);
  await bus.close();
  pub.disconnect();
  sub.disconnect();
});
