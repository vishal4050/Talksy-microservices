import { DOMAIN, SOCKET } from "@talksy/shared";

export const sessionRoom = (sessionId) => `session:${sessionId}`;
export const userRoom = (userId) => `user:${userId}`;
const rooms = (userIds) => userIds.map((id) => userRoom(id));

// After a restart the old events are still delivered to us. Sending those to
// browsers would show old messages twice, so they are skipped.
const MAX_AGE_MS = 30_000;

/** Turns events from the other services into Socket.IO events for browsers. */
export const createDomainHandlers = (io, members) => {
  const send = (userIds, event, data) => {
    // io.to([]) would send to everybody.
    if (userIds.length) io.to(rooms(userIds)).emit(event, data);
  };

  const handlers = {
    [DOMAIN.FRIEND_REQUESTED]: ({ receiverId }) =>
      send([receiverId], SOCKET.NEW_REQUEST),

    [DOMAIN.CHAT_CREATED]: ({ chatId, name, groupChat, creator, members }) => {
      if (groupChat)
        send(members, SOCKET.ALERT, { chatId, message: `Welcome to ${name} group` });
      send(members.filter((id) => id !== creator), SOCKET.REFETCH_CHATS);
    },

    [DOMAIN.CHAT_RENAMED]: ({ members }) => send(members, SOCKET.REFETCH_CHATS),
    [DOMAIN.CHAT_DELETED]: ({ members }) => send(members, SOCKET.REFETCH_CHATS),

    [DOMAIN.MEMBERS_ADDED]: ({ chatId, members, names }) => {
      send(members, SOCKET.ALERT, {
        chatId,
        message: `${names.join(", ")} has been added in the group`,
      });
      send(members, SOCKET.REFETCH_CHATS);
    },

    [DOMAIN.MEMBER_REMOVED]: ({ chatId, members, removedId, name }) => {
      send(members, SOCKET.ALERT, {
        chatId,
        message: `${name} has been removed from the group`,
      });
      send([...members, removedId], SOCKET.REFETCH_CHATS);
    },

    [DOMAIN.MEMBER_LEFT]: ({ chatId, members, leftId, name }) => {
      send(members, SOCKET.ALERT, {
        chatId,
        message: `${name} has left the group`,
      });
      send([...members, leftId], SOCKET.REFETCH_CHATS);
    },

    [DOMAIN.MESSAGE_CREATED]: ({ chatId, members, message }) => {
      send(members, SOCKET.NEW_MESSAGE, { chatId, message });
      send(members, SOCKET.NEW_MESSAGE_ALERT, { chatId });
    },

    [DOMAIN.MESSAGE_EDITED]: ({ chatId, members, messageId, content }) =>
      send(members, SOCKET.MESSAGE_EDITED, { chatId, messageId, content }),

    [DOMAIN.MESSAGE_DELETED]: ({ chatId, members, messageId, deletedAt }) =>
      send(members, SOCKET.MESSAGE_DELETED, { chatId, messageId, deletedAt }),

    // Deleted for one person only: tells their other tabs and devices.
    [DOMAIN.MESSAGE_HIDDEN]: ({ chatId, userId, messageId }) =>
      send([userId], SOCKET.MESSAGE_HIDDEN, { chatId, messageId }),

    // Friends must stop encrypting with the old key at once.
    [DOMAIN.KEYS_CHANGED]: async ({ userId }) =>
      send(await members.contacts(userId), SOCKET.KEYS_CHANGED, { userId }),
  };

  return {
    // Never skipped: a logged out device must stop receiving messages.
    [DOMAIN.SESSIONS_ENDED]: ({ sessionIds }) =>
      io.in(sessionIds.map(sessionRoom)).disconnectSockets(true),

    ...Object.fromEntries(Object.entries(handlers).map(([type, handler]) => [
      type,
      async (data, { publishedAt }) => {
        if (type.startsWith("chat.")) await members.forget(data.chatId);
        if (Date.now() - publishedAt <= MAX_AGE_MS) await handler(data);
      },
    ])),
  };
};
