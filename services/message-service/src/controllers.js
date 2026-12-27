import { DOMAIN, ErrorHandler, TryCatch } from "@talksy/shared";
import { bus, chatService, getChatForMember, loadUsers, mediaService } from "./clients.js";
import { assertEdit, assertEnvelope } from "./envelope.js";
import { Message } from "./model.js";

const PER_PAGE = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
// The same times as WhatsApp, and as in client/src/constants/config.js
const EDIT_WINDOW_MS = 15 * 60 * 1000;
const DELETE_WINDOW_MS = 60 * 60 * 60 * 1000; // two and a half days

// Saves the message, then announces it. realtime-service delivers it.
const saveMessage = async ({ chat, senderId, content, attachments = [] }) => {
  const findUser = await loadUsers([senderId]);
  const message = await Message.create({
    chat: chat._id,
    sender: senderId,
    content,
    attachments,
  });

  await bus.publish(DOMAIN.MESSAGE_CREATED, {
    chatId: chat._id,
    members: chat.members,
    message: {
      _id: message._id,
      content,
      attachments,
      chat: chat._id,
      sender: { _id: senderId, name: findUser(senderId).name },
      createdAt: message.createdAt,
    },
  });
  return message;
};

export const sendAttachments = TryCatch(async (req, res, next) => {
  const uploads = req.files || [];
  if (!uploads.length)
    return next(new ErrorHandler("Please Upload Attachments", 400));

  const { chatId, content } = req.body;
  const chat = await getChatForMember(chatId, req.user);
  assertEnvelope(content, chat);

  // Files arrive encrypted. Their names and types are inside the envelope.
  const form = new FormData();
  uploads.forEach(({ buffer }) => form.append("files", new Blob([buffer]), "encrypted"));
  const { files } = await mediaService.post("/internal/media/encrypted", form);

  try {
    const message = await saveMessage({
      chat,
      senderId: req.user,
      content,
      attachments: files,
    });
    res.json({ success: true, message });
  } catch (error) {
    await bus.publish(DOMAIN.MEDIA_ORPHANED, {
      publicIds: files.map((file) => file.public_id),
    });
    throw error;
  }
});

const findMessage = async (req) => {
  const message = await Message.findById(req.params.id);
  if (!message) throw new ErrorHandler("Message not found", 404);
  return { message, chat: await getChatForMember(message.chat, req.user) };
};

/** For everyone: the text and files are removed, and only a note stays. */
export const deleteMessage = TryCatch(async (req, res, next) => {
  const { message, chat } = await findMessage(req);
  if (message.sender.toString() !== req.user)
    return next(new ErrorHandler("You can only delete your own messages for everyone", 403));
  if (Date.now() - message.createdAt.getTime() > DELETE_WINDOW_MS)
    return next(new ErrorHandler("This message is too old to delete it for everyone", 403));

  const deletedAt = message.deletedAt ?? new Date();
  await Message.updateOne(
    { _id: message._id }, { content: "", attachments: [], deletedAt }
  );

  const publicIds = message.attachments.map((file) => file.public_id);
  if (publicIds.length) await bus.publish(DOMAIN.MEDIA_ORPHANED, { publicIds });
  await bus.publish(DOMAIN.MESSAGE_DELETED, {
    chatId: message.chat,
    members: chat.members,
    messageId: message._id,
    deletedAt,
  });
  res.json({ success: true, message: "Message deleted" });
});

/** For me: everybody else still sees it. */
export const hideMessage = TryCatch(async (req, res) => {
  const { message } = await findMessage(req);
  await Message.updateOne({ _id: message._id }, { $addToSet: { hiddenFor: req.user } });
  await bus.publish(DOMAIN.MESSAGE_HIDDEN, {
    chatId: message.chat,
    userId: req.user,
    messageId: message._id,
  });
  res.json({ success: true, message: "Message deleted for you" });
});

export const editMessage = TryCatch(async (req, res, next) => {
  const { content } = req.body;
  const { message, chat } = await findMessage(req);
  if (message.sender.toString() !== req.user)
    return next(new ErrorHandler("You can only edit your own messages", 403));
  if (Date.now() - message.createdAt.getTime() > EDIT_WINDOW_MS)
    return next(new ErrorHandler("Messages can only be edited for 15 minutes", 403));
  assertEdit(content, message.content, chat);

  // Only if it was not changed or deleted in the meantime.
  const { modifiedCount } = await Message.updateOne(
    { _id: message._id, content: message.content },
    { content }
  );
  if (!modifiedCount)
    return next(new ErrorHandler("The message has changed, please try again", 409));

  await bus.publish(DOMAIN.MESSAGE_EDITED, {
    chatId: message.chat,
    members: chat.members,
    messageId: message._id,
    content,
  });
  res.json({ success: true, message: "Message edited" });
});

export const getMessages = TryCatch(async (req, res) => {
  const chat = req.params.id;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  await getChatForMember(chat, req.user);

  const [messages, total] = await Promise.all([
    Message.find({ chat })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * PER_PAGE)
      .limit(PER_PAGE)
      .lean(),
    Message.countDocuments({ chat }),
  ]);
  // Removed after counting pages, so hiding a message does not move the others
  // to a different page while someone is scrolling.
  const visible = messages.filter(
    ({ hiddenFor = [] }) => !hiddenFor.some((id) => id.toString() === req.user)
  );
  const findUser = await loadUsers(visible.map(({ sender }) => sender));

  res.json({
    success: true,
    messages: visible.reverse().map(({ hiddenFor, ...message }) => {
      const { _id, name } = findUser(message.sender);
      return { ...message, sender: { _id, name } };
    }),
    totalPages: Math.ceil(total / PER_PAGE),
  });
});

// -------------------------------------------------------------- internal

// Text messages arrive over the socket, through realtime-service.
export const createMessage = TryCatch(async (req, res) => {
  const { chatId, senderId, content } = req.body;
  const chat = await getChatForMember(chatId, senderId);
  assertEnvelope(content, chat);
  const message = await saveMessage({ chat, senderId, content });
  res.status(201).json({ messageId: message._id });
});

export const getAllMessages = TryCatch(async (_req, res) => {
  const [messages, { chats }] = await Promise.all([
    // Admins see who wrote when. The content is not even loaded.
    Message.find({}, "-content").lean(),
    chatService.get("/internal/chats"),
  ]);
  const findUser = await loadUsers(messages.map(({ sender }) => sender));
  const isGroup = new Map(chats.map((chat) => [chat._id, chat.groupChat]));

  res.json({
    messages: messages.map(({ _id, attachments, sender, chat, createdAt }) => {
      const { _id: senderId, name, avatar } = findUser(sender);
      return {
        _id,
        attachmentCount: attachments.length,
        createdAt,
        chat,
        groupChat: isGroup.get(String(chat)) ?? false,
        sender: { _id: senderId, name, avatar },
      };
    }),
  });
});

export const getCountsByChat = TryCatch(async (_req, res) => {
  const counts = await Message.aggregate([
    { $group: { _id: "$chat", total: { $sum: 1 } } },
  ]);
  res.json({ counts });
});

export const getMessageStats = TryCatch(async (_req, res) => {
  const now = Date.now();
  const [messagesCount, recent] = await Promise.all([
    Message.countDocuments(),
    Message.find({ createdAt: { $gt: new Date(now - 7 * DAY_MS) } }, "createdAt").lean(),
  ]);

  // Index 6 is the last 24 hours, index 0 is seven days ago.
  const messagesChart = new Array(7).fill(0);
  recent.forEach(({ createdAt }) => {
    const daysAgo = Math.max(0, Math.floor((now - createdAt.getTime()) / DAY_MS));
    if (daysAgo < 7) messagesChart[6 - daysAgo]++;
  });

  res.json({ messagesCount, messagesChart });
});

// ---------------------------------------------------------------- events

export const onChatDeleted = async ({ chatId }) => {
  const withFiles = await Message.find(
    { chat: chatId, "attachments.0": { $exists: true } },
    "attachments"
  ).lean();
  const publicIds = withFiles.flatMap(({ attachments }) =>
    attachments.map((file) => file.public_id)
  );

  if (publicIds.length) await bus.publish(DOMAIN.MEDIA_ORPHANED, { publicIds });
  await Message.deleteMany({ chat: chatId });
};
