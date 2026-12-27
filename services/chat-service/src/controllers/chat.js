import { DOMAIN, ErrorHandler, TryCatch } from "@talksy/shared";
import { bus, loadUsers } from "../clients.js";
import { Chat } from "../model.js";

const MAX_MEMBERS = 100;
const MIN_MEMBERS = 3;

const unique = (ids) => [...new Set(ids.map(String))];

const assertFriends = async (userId, ids) => {
  const chats = await Chat.find({ members: userId, groupChat: false }, "members").lean();
  const friends = new Set(chats.flatMap((chat) => chat.members.map(String)));
  if (!ids.every((id) => friends.has(id)))
    throw new ErrorHandler("You can only add your friends", 403);
};

const findChatOfMember = async (chatId, userId) => {
  const chat = await Chat.findById(chatId);
  if (!chat) throw new ErrorHandler("Chat not found", 404);
  if (!chat.hasMember(userId))
    throw new ErrorHandler("You are not allowed to access this chat", 403);
  return chat;
};

const findGroupOfCreator = async (chatId, userId, action) => {
  const chat = await Chat.findById(chatId);
  if (!chat) throw new ErrorHandler("Chat not found", 404);
  if (!chat.groupChat) throw new ErrorHandler("This is not a group chat", 400);
  if (chat.creator?.toString() !== userId)
    throw new ErrorHandler(`You are not allowed to ${action}`, 403);
  return chat;
};

export const newGroupChat = TryCatch(async (req, res, next) => {
  const { name } = req.body;
  const members = unique([...req.body.members, req.user]);

  if (members.length < MIN_MEMBERS)
    return next(new ErrorHandler("Group must have at least 3 members", 400));
  if (members.length > MAX_MEMBERS)
    return next(new ErrorHandler("Group members limit reached", 400));
  await assertFriends(req.user, members.filter((id) => id !== req.user));

  const findUser = await loadUsers(members);
  if (!members.every(findUser.exists))
    return next(new ErrorHandler("Some members do not exist", 400));

  const chat = await Chat.create({ name, groupChat: true, creator: req.user, members });

  await bus.publish(DOMAIN.CHAT_CREATED, {
    chatId: chat._id,
    name,
    groupChat: true,
    creator: req.user,
    members,
  });

  res.status(201).json({ success: true, message: "Group Created" });
});

export const getMyChats = TryCatch(async (req, res) => {
  const chats = await Chat.find({ members: req.user });
  const findUser = await loadUsers(chats.flatMap((chat) => chat.members));

  res.json({
    success: true,
    chats: chats.map(({ _id, name, members, groupChat }) => {
      const others = members.filter((id) => id.toString() !== req.user);
      const friend = groupChat ? null : findUser(others[0]);

      return {
        _id,
        groupChat,
        name: friend ? friend.name : name,
        avatar: friend
          ? [friend.avatar]
          : members.slice(0, 3).map((id) => findUser(id).avatar),
        members: others,
      };
    }),
  });
});

export const getMyGroups = TryCatch(async (req, res) => {
  const chats = await Chat.find({
    members: req.user,
    groupChat: true,
    creator: req.user,
  });
  const findUser = await loadUsers(chats.flatMap((chat) => chat.members.slice(0, 3)));

  res.json({
    success: true,
    groups: chats.map(({ _id, groupChat, name, members }) => ({
      _id,
      groupChat,
      name,
      avatar: members.slice(0, 3).map((id) => findUser(id).avatar),
    })),
  });
});

export const getChatDetails = TryCatch(async (req, res) => {
  const chat = (await findChatOfMember(req.params.id, req.user)).toObject();

  if (req.query.populate === "true") {
    const findUser = await loadUsers(chat.members);
    chat.members = chat.members.map((id) => {
      const { _id, name, username, avatar } = findUser(id);
      return { _id, name, username, avatar };
    });
  }

  res.json({ success: true, chat });
});

export const addMembers = TryCatch(async (req, res, next) => {
  const chat = await findGroupOfCreator(req.body.chatId, req.user, "add members");
  const added = unique(req.body.members).filter((id) => !chat.hasMember(id));

  if (!added.length)
    return next(new ErrorHandler("They are already in the group", 400));
  if (chat.members.length + added.length > MAX_MEMBERS)
    return next(new ErrorHandler("Group members limit reached", 400));
  await assertFriends(req.user, added);

  const findUser = await loadUsers(added);
  if (!added.every(findUser.exists))
    return next(new ErrorHandler("Some members do not exist", 400));

  chat.members.push(...added);
  await chat.save();

  await bus.publish(DOMAIN.MEMBERS_ADDED, {
    chatId: chat._id,
    members: chat.members,
    names: added.map((id) => findUser(id).name),
  });

  res.json({ success: true, message: "Members added successfully" });
});

export const removeMember = TryCatch(async (req, res, next) => {
  const { userId, chatId } = req.body;
  const chat = await findGroupOfCreator(chatId, req.user, "remove members");

  if (!chat.hasMember(userId))
    return next(new ErrorHandler("User is not in this group", 400));
  if (userId === req.user)
    return next(new ErrorHandler("Use Leave Group to leave your own group", 400));
  if (chat.members.length <= MIN_MEMBERS)
    return next(new ErrorHandler("Group must have at least 3 members", 400));

  const findUser = await loadUsers([userId]);
  chat.members = chat.members.filter((id) => id.toString() !== userId);
  await chat.save();

  await bus.publish(DOMAIN.MEMBER_REMOVED, {
    chatId,
    members: chat.members,
    removedId: userId,
    name: findUser(userId).name,
  });

  res.json({ success: true, message: "Member removed successfully" });
});

export const leaveGroup = TryCatch(async (req, res, next) => {
  const chat = await findChatOfMember(req.params.id, req.user);

  if (!chat.groupChat)
    return next(new ErrorHandler("This is not a group chat", 400));

  const remaining = chat.members.filter((id) => id.toString() !== req.user);
  if (remaining.length < MIN_MEMBERS)
    return next(new ErrorHandler("Group must have at least 3 members", 400));

  const findUser = await loadUsers([req.user]);

  // Someone else takes over when the creator leaves.
  if (chat.creator?.toString() === req.user)
    chat.creator = remaining[Math.floor(Math.random() * remaining.length)];
  chat.members = remaining;
  await chat.save();

  await bus.publish(DOMAIN.MEMBER_LEFT, {
    chatId: chat._id,
    members: remaining,
    leftId: req.user,
    name: findUser(req.user).name,
  });

  res.json({ success: true, message: "Leave Group Successfully" });
});

export const renameGroup = TryCatch(async (req, res) => {
  const chat = await findGroupOfCreator(req.params.id, req.user, "rename the group");
  chat.name = req.body.name;
  await chat.save();

  await bus.publish(DOMAIN.CHAT_RENAMED, {
    chatId: chat._id,
    name: chat.name,
    members: chat.members,
  });

  res.json({ success: true, message: "Group renamed successfully" });
});

export const deleteChat = TryCatch(async (req, res, next) => {
  const chat = await findChatOfMember(req.params.id, req.user);

  if (chat.groupChat && chat.creator?.toString() !== req.user)
    return next(new ErrorHandler("You are not allowed to delete the group", 403));

  await chat.deleteOne();

  // message-service removes the messages and files when it sees this event.
  await bus.publish(DOMAIN.CHAT_DELETED, {
    chatId: chat._id,
    members: chat.members,
  });

  res.json({ success: true, message: "Chat deleted successfully" });
});
