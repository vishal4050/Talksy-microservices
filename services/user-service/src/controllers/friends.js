import { DOMAIN, ErrorHandler, TryCatch } from "@talksy/shared";
import { bus, chatService } from "../clients.js";
import { Request } from "../models/request.js";
import { User } from "../models/user.js";

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Never the email, phone number or login ID.
const toPublic = ({ _id, name, username, avatar }) => ({
  _id,
  name,
  username,
  avatar: avatar.url,
});

const getFriendIds = async (userId) =>
  (await chatService.get(`/internal/users/${userId}/friends`)).friends;

export const searchUser = TryCatch(async (req, res) => {
  const name = String(req.query.name ?? "").trim().replace(/^@/, "").slice(0, 100);

  // An empty search would hand out the list of all users.
  if (name.length < 2) return res.json({ success: true, users: [] });

  const friends = await getFriendIds(req.user);

  const pattern = escapeRegex(name);
  const users = await User.find({
    _id: { $nin: [...friends, req.user] },
    $or: [
      { name: { $regex: pattern, $options: "i" } },
      { username: { $regex: `^${pattern}`, $options: "i" } },
    ],
  }).limit(50);

  res.json({ success: true, users: users.map(toPublic) });
});

export const sendFriendRequest = TryCatch(async (req, res, next) => {
  const { userId } = req.body;

  if (userId === req.user)
    return next(new ErrorHandler("You cannot add yourself", 400));

  const [receiver, existing, friends] = await Promise.all([
    User.exists({ _id: userId }),
    Request.exists({
      $or: [
        { sender: req.user, receiver: userId },
        { sender: userId, receiver: req.user },
      ],
    }),
    getFriendIds(req.user),
  ]);

  if (!receiver) return next(new ErrorHandler("User not found", 404));
  if (existing) return next(new ErrorHandler("Request already sent", 400));
  if (friends.includes(userId))
    return next(new ErrorHandler("You are already friends", 400));

  await Request.create({ sender: req.user, receiver: userId });
  await bus.publish(DOMAIN.FRIEND_REQUESTED, {
    senderId: req.user,
    receiverId: userId,
  });

  res.json({ success: true, message: "Friend Request Sent" });
});

export const acceptFriendRequest = TryCatch(async (req, res, next) => {
  const { requestId, accept } = req.body;
  const request = await Request.findById(requestId)
    .populate("sender", "name")
    .populate("receiver", "name");

  if (!request) return next(new ErrorHandler("Request not found", 404));
  if (request.receiver._id.toString() !== req.user)
    return next(
      new ErrorHandler("You are not authorized to accept this request", 403)
    );

  if (!accept) {
    await request.deleteOne();
    return res.json({ success: true, message: "Friend Request Rejected" });
  }

  // The chat is created first and creating it twice is harmless, so if
  // anything fails in between the user can simply press Accept again.
  await chatService.post("/internal/chats/private", {
    members: [request.sender._id, request.receiver._id],
    name: `${request.sender.name}-${request.receiver.name}`,
  });
  await request.deleteOne();

  res.json({
    success: true,
    message: "Friend Request Accepted",
    senderId: request.sender._id,
  });
});

export const getMyNotifications = TryCatch(async (req, res) => {
  const requests = await Request.find({ receiver: req.user }).populate(
    "sender",
    "name username avatar"
  );

  res.json({
    success: true,
    allRequests: requests
      .filter(({ sender }) => sender)
      .map(({ _id, sender }) => ({ _id, sender: toPublic(sender) })),
  });
});

export const getMyFriends = TryCatch(async (req, res, next) => {
  const { chatId } = req.query;
  let ids = await getFriendIds(req.user);

  // With a chatId, only return friends who are not in that chat yet.
  if (chatId) {
    const { chat } = await chatService.get(
      `/internal/chats/${encodeURIComponent(chatId)}`
    );
    if (!chat.members.includes(req.user))
      return next(new ErrorHandler("You are not allowed to access this chat", 403));
    ids = ids.filter((id) => !chat.members.includes(id));
  }

  const friends = await User.find({ _id: { $in: ids } }, "name username avatar");
  res.json({ success: true, friends: friends.map(toPublic) });
});
