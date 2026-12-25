import { body, createService, env, isAuthenticated, param, validate } from "@talksy/shared";
import { closeDB, connectDB, isDBReady } from "@talksy/shared/db";
import express from "express";
import { bus, logger } from "./clients.js";
import {
  addMembers,
  deleteChat,
  getChatDetails,
  getMyChats,
  getMyGroups,
  leaveGroup,
  newGroupChat,
  removeMember,
  renameGroup,
} from "./controllers/chat.js";
import {
  createPrivateChat,
  getAllChats,
  getChat,
  getChatCountsByUser,
  getChatStats,
  getContactIds,
  getFriendIds,
} from "./controllers/internal.js";

const { app, start, protect } = createService({
  name: "chat-service",
  port: 4002,
  logger,
  checks: { mongo: isDBReady, redis: bus.isReady },
});
protect();

const idParam = () => param("id", "Invalid ID").isMongoId();
const chatId = () => body("chatId", "Invalid Chat ID").isMongoId();
const groupName = () =>
  body("name", "Please Enter Name (up to 110 characters)")
    .isString()
    .trim()
    .isLength({ min: 1, max: 110 });
const memberList = (min, max) => [
  body("members", `Members must be ${min}-${max}`).isArray({ min, max }),
  body("members.*", "Invalid member ID").isMongoId(),
];

const chat = express.Router();
chat.use(isAuthenticated);

chat.post("/new", validate(groupName(), ...memberList(2, 99)), newGroupChat);
chat.get("/my", getMyChats);
chat.get("/my/groups", getMyGroups);
chat.put("/addmembers", validate(chatId(), ...memberList(1, 97)), addMembers);
chat.put(
  "/removemember",
  validate(chatId(), body("userId", "Invalid User ID").isMongoId()),
  removeMember
);
chat.delete("/leave/:id", validate(idParam()), leaveGroup);
chat
  .route("/:id")
  .get(validate(idParam()), getChatDetails)
  .put(validate(idParam(), groupName()), renameGroup)
  .delete(validate(idParam()), deleteChat);

app.use("/api/v1/chat", chat);

// Called by other services only, the gateway never forwards these.
app.get("/internal/chats", getAllChats);
app.get("/internal/chats/counts-by-user", getChatCountsByUser);
app.get("/internal/chats/:id", validate(idParam()), getChat);
app.post(
  "/internal/chats/private",
  validate(groupName(), ...memberList(2, 2)),
  createPrivateChat
);
app.get("/internal/users/:id/friends", validate(idParam()), getFriendIds);
app.get("/internal/users/:id/contacts", validate(idParam()), getContactIds);
app.get("/internal/stats", getChatStats);

await connectDB(env("CHAT_DB_NAME", "talksy_chats"), logger);
start(async () => {
  await bus.close();
  await closeDB();
});
