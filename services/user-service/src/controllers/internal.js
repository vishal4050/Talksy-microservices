import { TryCatch } from "@talksy/shared";
import { User } from "../models/user.js";

const toPublic = ({ _id, name, username, avatar }) => ({
  _id,
  name,
  username,
  avatar: avatar.url,
});

export const getUsersByIds = TryCatch(async (req, res) => {
  const users = await User.find(
    { _id: { $in: req.body.ids } },
    "name username avatar"
  ).lean();
  res.json({ users: users.map(toPublic) });
});

export const getAllUsers = TryCatch(async (_req, res) => {
  const users = await User.find({}, "name username avatar").lean();
  res.json({ users: users.map(toPublic) });
});

export const getUserStats = TryCatch(async (_req, res) => {
  res.json({ usersCount: await User.countDocuments() });
});
