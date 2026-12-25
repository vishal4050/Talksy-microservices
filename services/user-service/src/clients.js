import {
  USER_SESSION_MS,
  createEventBus,
  createLogger,
  createServiceClient,
  createSessions,
  serviceUrls,
} from "@talksy/shared";

export const logger = createLogger("user-service");
export const bus = createEventBus(logger);
export const sessions = createSessions(bus.redis, "user", USER_SESSION_MS);
export const chatService = createServiceClient("Chat service", serviceUrls.chat());
export const mediaService = createServiceClient("Media service", serviceUrls.media(), {
  timeout: 60_000,
});
