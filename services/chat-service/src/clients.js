import { createEventBus, createLogger, createServiceClient, serviceUrls } from "@talksy/shared";

export const logger = createLogger("chat-service");
export const bus = createEventBus(logger);

const userService = createServiceClient("User service", serviceUrls.user());

const DELETED_USER = { name: "Deleted User", avatar: "" };

/** Loads users by ID and returns a lookup function. */
export const loadUsers = async (ids) => {
  const unique = [...new Set(ids.map(String))];
  if (!unique.length) return () => DELETED_USER;

  const { users } = await userService.post("/internal/users/batch", { ids: unique });
  const byId = new Map(users.map((user) => [user._id, user]));

  const find = (id) => byId.get(String(id)) || { _id: String(id), ...DELETED_USER };
  find.exists = (id) => byId.has(String(id));
  return find;
};
