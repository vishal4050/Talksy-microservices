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
  useResetToken,
} from "../codes.js";
import { canText, sendAlreadyUsed, sendCheckCode, sendResetCode } from "../deliver.js";
import { User } from "../models/user.js";
import { toEmail, toPhone } from "../normalize.js";
import { checkPassword, clearLoginFailures, hash, sendSession } from "./auth.js";

/** Finds an account by username, email or phone number. */
const findAccount = async (identifier) => {
  const email = toEmail(identifier);
  if (email) return User.findOne({ email });
  // First, because an old username may look like a phone number.
  const byName = await User.findOne({ username: identifier });
  if (byName) return byName;
  const phone = toPhone(identifier);
  return phone && User.findOne({ phone });
};

/**
 * The browser derives the login key from the password and the username, so it
 * needs the username first. New accounts have a random one that says nothing
 * about the person. For an unknown email or phone number the answer is made up,
 * always the same, so it does not reveal who has an account.
 */
export const identify = TryCatch(async (req, res) => {
  const { identifier } = req.body;
  const user = await findAccount(identifier);
  const contact = toEmail(identifier) || toPhone(identifier);
  const madeUp = () =>
    `u${createHmac("sha256", env("INTERNAL_API_KEY")).update(`identify:${contact}`).digest("hex").slice(0, 24)}`;
  res.json({ success: true, username: user?.username ?? (contact ? madeUp() : identifier) });
});

// ------------------------------------------------------ email and phone

/** Sends codes to an email address and phone number that are not checked yet. */
const sendCodes = async (res, { email, phone }, owner) => {
  await assertMaySend(email);
  const taken = await User.findOne({ email });
  if (taken && String(taken._id) !== owner) await sendAlreadyUsed(email);
  else await sendCheckCode("email", email, await createCode("check", email));

  if (canText) {
    await assertMaySend(phone);
    await sendCheckCode("phone", phone, await createCode("check", phone));
  }
  res.json({ success: true, needsPhoneCode: canText, message: "Code sent" });
};

export const sendSignupCodes = TryCatch((req, res) => sendCodes(res, req.body));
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

export const setContact = TryCatch(async (req, res) => {
  // Whoever owns the email can reset the password, so changing it needs one.
  const user = await checkPassword({ _id: req.user }, req.body.password);
  const { contact, done } = await checkContact(req.body, req.user);
  user.set(contact);
  await user.save();
  await done();
  res.json({ success: true, contact, message: "Email and phone number saved" });
});

// --------------------------------------------------- forgotten password

export const sendReset = TryCatch(async (req, res) => {
  const { identifier } = req.body;
  await assertMaySend(toEmail(identifier) || toPhone(identifier) || identifier);

  // The answer is the same with and without an account, and does not wait for
  // the mail server, because that would show the difference.
  res.json({
    success: true,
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
    username: user.username,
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
