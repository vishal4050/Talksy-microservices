import {
  DOMAIN,
  body,
  createService,
  env,
  isAuthenticated,
  param,
  validate,
} from "@talksy/shared";
import { closeDB, connectDB, isDBReady } from "@talksy/shared/db";
import express from "express";
import multer from "multer";
import { bus, logger } from "./clients.js";
import { MAX_ENVELOPE } from "./envelope.js";
import {
  createMessage,
  deleteMessage,
  editMessage,
  getAllMessages,
  getCountsByChat,
  getMessageStats,
  getMessages,
  hideMessage,
  onChatDeleted,
  sendAttachments,
} from "./controllers.js";

const { app, start, protect } = createService({
  name: "message-service",
  port: 4003,
  logger,
  checks: { mongo: isDBReady, redis: bus.isReady },
});
protect();

const attachments = multer({
  limits: {
    // Encryption adds 16 bytes to each file.
    fileSize: Number(env("MAX_FILE_SIZE_MB", "5")) * 1024 * 1024 + 16,
    fieldSize: MAX_ENVELOPE,
  },
}).array("files", 5);

const envelope = () =>
  body("content", "Message is empty or too long")
    .isString()
    .isLength({ min: 1, max: MAX_ENVELOPE });
const chatId = () => body("chatId", "Invalid Chat ID").isMongoId();

const message = express.Router();
message.use(isAuthenticated);
message.post("/", attachments, validate(chatId(), envelope()), sendAttachments);
const messageId = () => param("id", "Invalid Message ID").isMongoId();
message.put("/:id", validate(messageId(), envelope()), editMessage);
message.put("/:id/hide", validate(messageId()), hideMessage);
message.delete("/:id", validate(messageId()), deleteMessage);
message.get("/:id", validate(param("id", "Invalid Chat ID").isMongoId()), getMessages);

app.use("/api/v1/chat/message", message);

// Called by other services only, the gateway never forwards these.
app.post(
  "/internal/messages",
  validate(
    chatId(),
    body("senderId", "Invalid sender").isMongoId(),
    envelope()
  ),
  createMessage
);
app.get("/internal/messages", getAllMessages);
app.get("/internal/messages/counts-by-chat", getCountsByChat);
app.get("/internal/stats", getMessageStats);

await connectDB(env("MESSAGE_DB_NAME", "talksy_messages"), logger);
await bus.subscribe("message-service", { [DOMAIN.CHAT_DELETED]: onChatDeleted });
start(async () => {
  await bus.close();
  await closeDB();
});
