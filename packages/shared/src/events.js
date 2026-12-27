// Socket.IO events, shared with client/src/constants/events.js
export const SOCKET = {
  ALERT: "ALERT",
  REFETCH_CHATS: "REFETCH_CHATS",
  NEW_MESSAGE_ALERT: "NEW_MESSAGE_ALERT",
  NEW_REQUEST: "NEW_REQUEST",
  NEW_MESSAGE: "NEW_MESSAGE",
  MESSAGE_EDITED: "MESSAGE_EDITED",
  MESSAGE_DELETED: "MESSAGE_DELETED",
  MESSAGE_HIDDEN: "MESSAGE_HIDDEN",
  KEYS_CHANGED: "KEYS_CHANGED",
  START_TYPING: "START_TYPING",
  STOP_TYPING: "STOP_TYPING",
  ONLINE_USERS: "ONLINE_USERS",
  GET_ONLINE_USERS: "GET_ONLINE_USERS",
  PRESENCE: "PRESENCE",
};

// Events the services publish to each other over Redis Streams.
export const DOMAIN = {
  FRIEND_REQUESTED: "friend.requested",
  CHAT_CREATED: "chat.created",
  CHAT_RENAMED: "chat.renamed",
  CHAT_DELETED: "chat.deleted",
  MEMBERS_ADDED: "chat.members_added",
  MEMBER_REMOVED: "chat.member_removed",
  MEMBER_LEFT: "chat.member_left",
  MESSAGE_CREATED: "message.created",
  MESSAGE_EDITED: "message.edited",
  MESSAGE_DELETED: "message.deleted",
  MESSAGE_HIDDEN: "message.hidden",
  MEDIA_ORPHANED: "media.orphaned",
  SESSIONS_ENDED: "user.sessions_ended",
  KEYS_CHANGED: "user.keys_changed",
};
