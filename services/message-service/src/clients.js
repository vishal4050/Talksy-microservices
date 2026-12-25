import {
  ErrorHandler,
  createEventBus,
  createLogger,
  createServiceClient,
  serviceUrls,
} from "@talksy/shared";

export const logger = createLogger("message-service");
export const bus = createEventBus(logger);
export const chatService = createServiceClient("Chat service", serviceUrls.chat());
export const mediaService = createServiceClient("Media service", serviceUrls.media(), {
  timeout: 60_000,
});
const userService = createServiceClient("User service", serviceUrls.user());

export const loadUsers = async (ids) => {
  const unique = [...new Set(ids.map(String))];
  const { users } = unique.length
    ? await userService.post("/internal/users/batch", { ids: unique })
    : { users: [] };
  const byId = new Map(users.map((user) => [user._id, user]));
  return (id) =>
    byId.get(String(id)) || { _id: String(id), name: "Deleted User", avatar: "" };
};

export const getChatForMember = async (chatId, userId) => {
  const { chat } = await chatService.get(`/internal/chats/${chatId}`);
  if (!chat.members.includes(userId))
    throw new ErrorHandler("You are not allowed to access this chat", 403);
  return chat;
};
