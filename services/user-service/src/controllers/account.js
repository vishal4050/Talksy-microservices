// Email, phone number, and a password that was forgotten.
import { DOMAIN, ErrorHandler, TryCatch, env } from "@talksy/shared";
import { createHmac } from "node:crypto";
import { bus, logger, sessions } from "../clients.js";
import {
  assertMaySend,
  checkCode,
  createCode,
  createResetToken,
  endCode,
  mayRetry,
  useResetToken,
} from "../codes.js";
import {
  assertMail,
  canMail,
  canText,
  sendAlreadyUsed,
  sendCheckCode,
  sendResetCode,
} from "../deliver.js";
import { User } from "../models/user.js";
import { isLoginId, toEmail, toPhone, toUsername } from "../normalize.js";
import { checkPassword, clearLoginFailures, hash, sendSession } from "./auth.js";

/** Finds an account by username, email or phone number. */
const findAccount = async (identifier) => {
  const email = toEmail(identifier);
  if (email) return User.findOne({ email });
  // First, because an old username may look like a phone number.
  const byName =
    (await User.findOne({ username: identifier })) ||
    (await User.findOne({ username: toUsername(identifier) ?? identifier }));
  if (byName) return byName;
  const phone = toPhone(identifier);
  return phone && User.findOne({ phone });
};

/** The name that is mixed into the password keys of an account. */
export const loginIdOf = (user) => user.loginId ?? user.username;

/**
 * The browser needs the login ID before it can derive the login key. For an
 * unknown account the answer is made up, always the same, so it does not reveal
 * who has one.
 *
 * An account with an email is only found by email or phone here. If the public
 * username worked too, both would return the same ID, and anyone could test
 * which username belongs to a phone number.
 */
export const identify = TryCatch(async (req, res) => {
  const { identifier } = req.body;
  const contact = toEmail(identifier) || toPhone(identifier);
  const user = await findAccount(identifier);
  const byContact = user && contact && [user.email, user.phone].includes(contact);
  const madeUp = () =>
    `u${createHmac("sha256", env("INTERNAL_API_KEY"))
      .update(`identify:${contact || identifier.toLowerCase()}`)
      .digest("hex")
      .slice(0, 24)}`;
  res.json({
    success: true,
    loginId: user && (byContact || !user.email) ? loginIdOf(user) : madeUp(),
  });
});

// ------------------------------------------------------------- username

export const assertUsernameFree = async (username, owner) => {
  // Older usernames may have capitals: "Vishal" also blocks "vishal".
  const user = await User.findOne({ username }).collation({ locale: "en", strength: 2 });
  if (user && String(user._id) !== owner)
    throw new ErrorHandler("This username is already taken", 400);
};

export const setUsername = TryCatch(async (req, res) => {
  const { username } = req.body;
  await assertUsernameFree(username, req.user);
  const user = await User.findById(req.user);
  user.set({ loginId: loginIdOf(user), username });
  await user.save();
  res.json({
    success: true,
    user: { username, loginId: user.loginId },
    message: `You are @${username} now`,
  });
});

// ------------------------------------------------------ email and phone

/** Sends codes to an email address and phone number that are not checked yet. */
const sendCodes = async (res, { email, phone }, owner) => {
  assertMail();
  const deliver = async (target, send) => {
    await assertMaySend(target);
    try {
      await send();
    } catch (error) {
      await mayRetry(target);
      throw error;
    }
  };

  await deliver(email, async () => {
    const taken = await User.findOne({ email });
    if (taken && String(taken._id) !== owner) await sendAlreadyUsed(email);
    else await sendCheckCode("email", email, await createCode("check", email));
  });
  if (canText)
    await deliver(phone, async () =>
      sendCheckCode("phone", phone, await createCode("check", phone))
    );
  res.json({ success: true, needsPhoneCode: canText, isPrinted: !canMail });
};

export const sendSignupCodes = TryCatch(async (req, res) => {
  await assertUsernameFree(req.body.username); // said now, not after the code
  await sendCodes(res, req.body);
});
export const sendContactCodes = TryCatch((req, res) => sendCodes(res, req.body, req.user));

/** Checks the codes and returns the fields to save, and what to do afterwards. */
export const checkContact = async ({ email, emailCode, phone, phoneCode }, owner) => {
  await checkCode("check", email, emailCode);
  if (canText) await checkCode("check", phone, phoneCode);

  const isTaken = async (filter) => {
    const user = await User.findOne(filter);
    return user && String(user._id) !== owner;
  };
  if (await isTaken({ email })) throw new ErrorHandler("This email is already used", 400);
  if (await isTaken({ phone }))
    throw new ErrorHandler("This phone number is already used", 400);

  return {
    contact: { email, phone, phoneVerified: canText },
    done: async () => {
      await endCode("check", email);
      if (canText) await endCode("check", phone);
    },
  };
};

/**
 * On older accounts the username is also the login ID. With an email it would
 * be given to anyone who asks for that email, so the browser sends the keys
 * once more, made with a random ID (newLogin). The recovery code depends on
 * the old ID and ends; the browser makes a new one afterwards.
 */
export const setContact = TryCatch(async (req, res, next) => {
  const { password, newLogin } = req.body;
  // Whoever owns the email can reset the password, so changing it needs one.
  const user = await checkPassword({ _id: req.user }, password);
  if (!isLoginId(loginIdOf(user)) && !newLogin)
    return next(new ErrorHandler("Please reload the page and try again", 400));
  const { contact, done } = await checkContact(req.body, req.user);

  user.set(contact);
  if (!isLoginId(loginIdOf(user)))
    user.set({
      loginId: newLogin.loginId,
      password: await hash(newLogin.password),
      keyBackup: newLogin.keyBackup,
      recovery: undefined,
      recoverySetAt: undefined,
    });
  await user.save();
  await done();
  res.json({
    success: true,
    contact: { ...contact, loginId: user.loginId },
    message: "Email and phone number saved",
  });
});

// --------------------------------------------------- forgotten password

export const sendReset = TryCatch(async (req, res) => {
  const { identifier } = req.body;
  assertMail();
  await assertMaySend(toEmail(identifier) || toPhone(identifier) || identifier);

  // The answer is the same with and without an account, and does not wait for
  // the mail server, because that would show the difference.
  res.json({
    success: true,
    isPrinted: !canMail,
    message: "If this account exists, a code is on its way",
  });

  try {
    const user = await findAccount(identifier);
    if (!user) return;
    const usePhone = canText && user.phoneVerified && user.phone === toPhone(identifier);
    const to = usePhone ? user.phone : user.email;
    if (!to) return;
    await sendResetCode(
      usePhone ? "phone" : "email", to, await createCode("reset", user._id), identifier
    );
  } catch (error) {
    logger.error("Could not send a reset code", error);
  }
});

export const checkReset = TryCatch(async (req, res) => {
  const { identifier, code } = req.body;
  const user = await findAccount(identifier);
  // An unknown account fails like a wrong code.
  const target = user?._id ?? `unknown:${identifier}`;
  await checkCode("reset", target, code);
  await endCode("reset", target);
  res.json({
    success: true,
    loginId: loginIdOf(user),
    resetToken: await createResetToken(user._id),
  });
});

/**
 * A new password without the recovery code. The old private keys can't be
 * opened, so the account gets new ones and its old messages stay locked. The
 * old public keys are kept: friends need them to read what they received.
 */
export const resetAccount = TryCatch(async (req, res, next) => {
  const { resetToken, newPassword, publicKeys, keyBackup } = req.body;
  const userId = await useResetToken(resetToken);
  const user = userId && (await User.findById(userId).select("+previousKeys"));
  if (!user) return next(new ErrorHandler("This took too long, please start again", 400));

  if (user.keyVersion) user.previousKeys.push(user.publicKeys);
  user.set({
    password: await hash(newPassword),
    keyVersion: 2,
    publicKeys,
    keyBackup,
    keysChangedAt: new Date(),
    recovery: undefined,
    recoverySetAt: undefined,
  });
  await user.save();
  await clearLoginFailures(user._id);

  const sessionIds = await sessions.endOthers(user._id);
  if (sessionIds.length) await bus.publish(DOMAIN.SESSIONS_ENDED, { sessionIds });
  await bus.publish(DOMAIN.KEYS_CHANGED, { userId: user._id });

  await sendSession(res, user, 200, "Password changed, you are logged in");
});
