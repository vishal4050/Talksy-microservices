import { createServiceClient, serviceUrls } from "@talksy/shared";

const TTL_SECONDS = 60;
const key = (chatId) => `talksy:chat-members:${chatId}`;

/** Chat members, cached because typing events would otherwise hit chat-service constantly. */
export const createMemberLookup = (redis) => {
  const chatService = createServiceClient("Chat service", serviceUrls.chat());

  return {
    get: async (chatId) => {
      const cached = await redis.get(key(chatId));
      if (cached) return JSON.parse(cached);

      const { chat } = await chatService.get(
        `/internal/chats/${encodeURIComponent(chatId)}`
      );
      await redis.set(key(chatId), JSON.stringify(chat.members), "EX", TTL_SECONDS);
      return chat.members;
    },
    /** Everyone who shares a chat with this user. Not cached: it must be current. */
    contacts: async (userId) =>
      (await chatService.get(`/internal/users/${userId}/contacts`)).contacts,
    forget: (chatId) => redis.del(key(chatId)),
  };
};
