import { DOMAIN, ErrorHandler, TryCatch } from "@talksy/shared";
import { bus, loadUsers } from "../clients.js";
import { Chat } from "../model.js";

export const getChat = TryCatch(async (req, res, next) => {
  const chat = await Chat.findById(req.params.id, "name groupChat members creator");
  if (!chat) return next(new ErrorHandler("Chat not found", 404));
  res.json({ chat });
});

export const getFriendIds = TryCatch(async (req, res) => {
  const { id } = req.params;
  const chats = await Chat.find({ members: id, groupChat: false }, "members").lean();
  const friends = chats.flatMap(({ members }) =>
    members.map(String).filter((member) => member !== id)
  );
  res.json({ friends: [...new Set(friends)] });
});

/** Everyone who shares a chat with this user. They may see the online status. */
export const getContactIds = TryCatch(async (req, res) => {
  const ids = await Chat.distinct("members", { members: req.params.id });
  res.json({ contacts: ids.map(String).filter((id) => id !== req.params.id) });
});

export const createPrivateChat = TryCatch(async (req, res) => {
  const { members, name } = req.body;

  const existing = await Chat.findOne({
    groupChat: false,
    members: { $all: members, $size: 2 },
  });
  if (existing) return res.json({ chatId: existing._id });

  const chat = await Chat.create({ name, members });
  await bus.publish(DOMAIN.CHAT_CREATED, {
    chatId: chat._id,
    name,
    groupChat: false,
    members,
  });
  res.status(201).json({ chatId: chat._id });
});

// ------------------------------------------------ used by admin-service

export const getAllChats = TryCatch(async (_req, res) => {
  const chats = await Chat.find().lean();
  const findUser = await loadUsers(
    chats.flatMap(({ members, creator }) => (creator ? [...members, creator] : members))
  );

  res.json({
    chats: chats.map(({ _id, groupChat, name, members, creator }) => ({
      _id,
      groupChat,
      name,
      members: members.map(findUser),
      creator: creator ? findUser(creator) : null,
    })),
  });
});

export const getChatCountsByUser = TryCatch(async (_req, res) => {
  const rows = await Chat.aggregate([
    { $unwind: "$members" },
    {
      $group: {
        _id: "$members",
        groups: { $sum: { $cond: ["$groupChat", 1, 0] } },
        friends: { $sum: { $cond: ["$groupChat", 0, 1] } },
      },
    },
  ]);
  res.json({ counts: rows });
});

export const getChatStats = TryCatch(async (_req, res) => {
  const [totalChatsCount, groupsCount] = await Promise.all([
    Chat.countDocuments(),
    Chat.countDocuments({ groupChat: true }),
  ]);
  res.json({ totalChatsCount, groupsCount });
});
