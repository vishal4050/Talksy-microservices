// One-time codes and reset tokens, kept in Redis for a few minutes.
import { ErrorHandler, env, safeEqual } from "@talksy/shared";
import { createHmac, randomBytes, randomInt } from "node:crypto";
import { bus } from "./clients.js";

const LIFETIME_S = 10 * 60;
const WAIT_S = 60;
const MAX_PER_HOUR = 5;
const MAX_TRIES = 5;

// With a secret key: a six digit number behind a plain hash is found at once.
const digest = (value) =>
  createHmac("sha256", env("INTERNAL_API_KEY")).update(value).digest("hex");

const codeKey = (purpose, target) => `talksy:code:${purpose}:${target}`;
const triesKey = (purpose, target) => `talksy:code-tries:${purpose}:${target}`;
const resetKey = (token) => `talksy:reset:${digest(token)}`;

const count = async (key, seconds) => {
  const total = await bus.redis.incr(key);
  if (total === 1) await bus.redis.expire(key, seconds);
  return total;
};

/** Limits how often a code is sent to one address, whoever asks for it. */
export const assertMaySend = async (target) => {
  if ((await count(`talksy:code-wait:${target}`, WAIT_S)) > 1)
    throw new ErrorHandler("Please wait a minute before asking for another code", 429);
  if ((await count(`talksy:code-sent:${target}`, 60 * 60)) > MAX_PER_HOUR)
    throw new ErrorHandler("Too many codes, please try again in an hour", 429);
};

/** After a failed delivery nobody should have to wait. */
export const mayRetry = (target) => bus.redis.del(`talksy:code-wait:${target}`);

/** Makes a new code. The one before stops working. */
export const createCode = async (purpose, target) => {
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  await bus.redis.set(
    codeKey(purpose, target), digest(`${purpose}:${target}:${code}`), "EX", LIFETIME_S
  );
  await bus.redis.del(triesKey(purpose, target));
  return code;
};

/** Throws unless the code is right. It stays valid until endCode. */
export const checkCode = async (purpose, target, code) => {
  // Counted before the check, so parallel guesses can't slip through.
  if ((await count(triesKey(purpose, target), LIFETIME_S)) > MAX_TRIES)
    throw new ErrorHandler("Too many wrong codes, please ask for a new one", 429);
  const expected = await bus.redis.get(codeKey(purpose, target));
  if (!expected || !safeEqual(expected, digest(`${purpose}:${target}:${code}`)))
    throw new ErrorHandler("The code is wrong or has expired", 400);
};

export const endCode = (purpose, target) => bus.redis.del(codeKey(purpose, target));

/** Proof that the reset code was right, for the step where the password is set. */
export const createResetToken = async (userId) => {
  const token = randomBytes(32).toString("base64url");
  await bus.redis.set(resetKey(token), String(userId), "EX", LIFETIME_S);
  return token;
};

/** Returns the user ID, once. */
export const useResetToken = (token) => bus.redis.getdel(resetKey(token));
