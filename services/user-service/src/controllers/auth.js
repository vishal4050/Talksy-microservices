import { DOMAIN, ErrorHandler, TryCatch } from "@talksy/shared";
import bcrypt from "bcryptjs";
import { bus, mediaService, sessions } from "../clients.js";
import { User } from "../models/user.js";

const WRONG_LOGIN = "Invalid Username or Password";
const MAX_FAILURES = 20;
const FAILURE_WINDOW_S = 15 * 60;

// Compared against when the user doesn't exist, so that both cases take
// equally long and the response time doesn't reveal which usernames exist.
const DUMMY_HASH = bcrypt.hashSync("no such user", 10);

const hash = (value) => bcrypt.hash(value, 10);

/** Checks a password with a limit per account, on top of the limit per IP. */
const checkPassword = async (filter, password, { upgraded = true } = {}) => {
  const user = await User.findOne(filter).select("+password +keyBackup");
  const key = `talksy:failed-login:${user?._id ?? JSON.stringify(filter)}`;

  // Counted before the check, so parallel guesses can't slip through.
  const failures = await bus.redis.incr(key);
  if (failures === 1) await bus.redis.expire(key, FAILURE_WINDOW_S);
  if (failures > MAX_FAILURES)
    throw new ErrorHandler("Too many attempts, please try again later", 429);

  const matches = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (!user || !matches || Boolean(user.keyVersion) !== upgraded)
    throw new ErrorHandler(WRONG_LOGIN, 401);

  await bus.redis.del(key);
  return user;
};

const sendSession = async (res, user, code, message) => {
  await sessions.create(res, user._id);
  const { password, keyBackup, ...profile } = user.toObject();
  res.status(code).json({ success: true, user: profile, keyBackup, message });
};

export const newUser = TryCatch(async (req, res, next) => {
  const { name, username, password, bio, publicKeys, keyBackup } = req.body;

  if (!req.file) return next(new ErrorHandler("Please Upload Avatar", 400));

  // Checked before the upload so a taken username doesn't cost a file.
  if (await User.exists({ username }))
    return next(new ErrorHandler("Username is already taken", 400));

  const form = new FormData();
  form.append("files", new Blob([req.file.buffer]), "avatar");
  const { files } = await mediaService.post("/internal/media/avatar", form);

  try {
    const user = await User.create({
      name,
      bio,
      username,
      password: await hash(password),
      keyVersion: 2,
      publicKeys,
      keyBackup,
      avatar: files[0],
    });
    await sendSession(res, user, 201, "User created");
  } catch (error) {
    await bus.publish(DOMAIN.MEDIA_ORPHANED, { publicIds: [files[0].public_id] });
    throw error;
  }
});

export const login = TryCatch(async (req, res) => {
  const { username, password } = req.body;
  const user = await checkPassword({ username }, password);
  await sendSession(res, user, 200, `Welcome Back, ${user.name}`);
});

/**
 * Moves an account from the old Talksy to end-to-end encryption. The old
 * password has been seen by the server, so the browser asks for a new one.
 */
export const upgradeAccount = TryCatch(async (req, res, next) => {
  const { username, oldPassword, password, publicKeys, keyBackup } = req.body;
  const old = await checkPassword({ username }, oldPassword, { upgraded: false });

  const user = await User.findOneAndUpdate(
    { _id: old._id, keyVersion: { $exists: false } },
    { password: await hash(password), keyVersion: 2, publicKeys, keyBackup },
    { returnDocument: "after" }
  ).select("+keyBackup");
  if (!user) return next(new ErrorHandler(WRONG_LOGIN, 401));

  await sendSession(res, user, 200, `Welcome Back, ${user.name}`);
});

export const logout = TryCatch(async (req, res) => {
  const sessionId = await sessions.end(req, res);
  if (sessionId) await bus.publish(DOMAIN.SESSIONS_ENDED, { sessionIds: [sessionId] });
  res.json({ success: true, message: "Logged out successfully" });
});

/** The encrypted private keys, needed to change the password. */
export const getKeyBackup = TryCatch(async (req, res) => {
  const user = await checkPassword({ _id: req.user }, req.body.password);
  res.json({ success: true, keyBackup: user.keyBackup });
});

export const changePassword = TryCatch(async (req, res) => {
  const { password, newPassword, keyBackup } = req.body;
  const user = await checkPassword({ _id: req.user }, password);

  user.password = await hash(newPassword);
  user.keyBackup = keyBackup;
  await user.save();

  // Whoever knew the old password is logged out everywhere.
  const current = await sessions.read(req.headers.cookie);
  const sessionIds = await sessions.endOthers(user._id, current?.id);
  if (sessionIds.length) await bus.publish(DOMAIN.SESSIONS_ENDED, { sessionIds });

  res.json({ success: true, message: "Password changed, other devices are logged out" });
});

export const getMyProfile = TryCatch(async (req, res, next) => {
  const user = await User.findById(req.user);
  if (!user) return next(new ErrorHandler("User not found", 404));
  res.json({ success: true, user });
});

export const getPublicKeys = TryCatch(async (req, res) => {
  const users = await User.find(
    { _id: { $in: req.body.ids }, keyVersion: 2 },
    "publicKeys"
  );
  res.json({
    success: true,
    keys: users.map(({ _id, publicKeys }) => ({ _id, publicKeys })),
  });
});
