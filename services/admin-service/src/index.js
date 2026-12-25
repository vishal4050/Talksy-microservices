import {
  ADMIN_SESSION_MS,
  ErrorHandler,
  TryCatch,
  assertSecrets,
  body,
  createLogger,
  createRedis,
  createService,
  createServiceClient,
  createSessions,
  env,
  safeEqual,
  serviceUrls,
  validate,
} from "@talksy/shared";
import express from "express";

const logger = createLogger("admin-service");
const redis = createRedis();
redis.on("error", (err) => logger.error(`Redis: ${err.message}`));
const sessions = createSessions(redis, "admin", ADMIN_SESSION_MS);

assertSecrets("ADMIN_SECRET_KEY");
const { app, start, protect } = createService({
  name: "admin-service",
  port: 4006,
  logger,
  checks: { redis: () => redis.status === "ready" },
});
protect();

const adminSecretKey = env("ADMIN_SECRET_KEY");

// This service has no database, it combines data from the other services.
const options = { timeout: 15_000 };
const userService = createServiceClient("User service", serviceUrls.user(), options);
const chatService = createServiceClient("Chat service", serviceUrls.chat(), options);
const messageService = createServiceClient("Message service", serviceUrls.message(), options);

const admin = express.Router();

admin.post(
  "/verify",
  validate(body("secretKey", "Please Enter Secret Key").isString().notEmpty()),
  TryCatch(async (req, res, next) => {
    if (!safeEqual(req.body.secretKey, adminSecretKey))
      return next(new ErrorHandler("Invalid Admin Key", 401));

    await sessions.create(res, "admin");
    res.json({ success: true, message: "Authenticated Successfully, Welcome BOSS" });
  })
);

admin.post(
  "/logout",
  TryCatch(async (req, res) => {
    await sessions.end(req, res);
    res.json({ success: true, message: "Logged Out Successfully" });
  })
);

admin.use(
  TryCatch(async (req, _res, next) => {
    if (!(await sessions.read(req.headers.cookie)))
      return next(new ErrorHandler("Only Admin can access this route", 401));
    next();
  })
);

admin.get("/", (_req, res) => res.json({ admin: true }));

admin.get(
  "/users",
  TryCatch(async (_req, res) => {
    const [{ users }, { counts }] = await Promise.all([
      userService.get("/internal/users"),
      chatService.get("/internal/chats/counts-by-user"),
    ]);
    const byUser = new Map(counts.map((row) => [row._id, row]));

    res.json({
      success: true,
      users: users.map((user) => ({
        ...user,
        groups: byUser.get(user._id)?.groups || 0,
        friends: byUser.get(user._id)?.friends || 0,
      })),
    });
  })
);

admin.get(
  "/chats",
  TryCatch(async (_req, res) => {
    const [{ chats }, { counts }] = await Promise.all([
      chatService.get("/internal/chats"),
      messageService.get("/internal/messages/counts-by-chat"),
    ]);
    const byChat = new Map(counts.map(({ _id, total }) => [_id, total]));

    res.json({
      success: true,
      chats: chats.map((chat) => ({
        ...chat,
        avatar: chat.members.slice(0, 3).map(({ avatar }) => avatar),
        creator: {
          name: chat.creator?.name || "None",
          avatar: chat.creator?.avatar || "",
        },
        totalMembers: chat.members.length,
        totalMessages: byChat.get(chat._id) || 0,
      })),
    });
  })
);

admin.get(
  "/messages",
  TryCatch(async (_req, res) => {
    const { messages } = await messageService.get("/internal/messages");
    res.json({ success: true, messages });
  })
);

admin.get(
  "/stats",
  TryCatch(async (_req, res) => {
    const [users, chats, messages] = await Promise.all(
      [userService, chatService, messageService].map((service) =>
        service.get("/internal/stats")
      )
    );
    res.json({ success: true, stats: { ...users, ...chats, ...messages } });
  })
);

app.use("/api/v1/admin", admin);
start(async () => redis.disconnect());
