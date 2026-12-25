import { parse } from "cookie";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { env, isProduction } from "./env.js";
import { ErrorHandler } from "./errors.js";

export const USER_ID_HEADER = "x-user-id";
export const INTERNAL_KEY_HEADER = "x-internal-key";

const sha256 = (value) => createHash("sha256").update(String(value)).digest();

// Hashing first makes both sides the same length, so length does not leak.
export const safeEqual = (a = "", b = "") => timingSafeEqual(sha256(a), sha256(b));

// ---------------------------------------------------------------- cookies

const SECURE = env("PUBLIC_API_URL", "http://localhost:3000").startsWith("https://");

// Browsers accept a "__Host-" cookie only over HTTPS and only from this exact
// host, so a hacked subdomain cannot plant one.
const cookieName = (kind) => `${SECURE ? "__Host-" : ""}talksy-${kind}`;

const cookieOptions = (maxAge) => {
  const sameSite = env("COOKIE_SAMESITE", "strict").toLowerCase();
  if (sameSite === "none" && !SECURE)
    throw new Error("COOKIE_SAMESITE=none needs an https PUBLIC_API_URL");
  return { maxAge, httpOnly: true, sameSite, secure: SECURE, path: "/" };
};

// --------------------------------------------------------------- sessions

/**
 * Login sessions in Redis. The cookie holds a random token; Redis only stores
 * its hash, so a leaked Redis dump cannot be used to log in. Unlike a JWT, a
 * session can be ended at once.
 *
 * kind: "user" or "admin". They use different cookies and different keys.
 */
export const createSessions = (redis, kind, ttlMs) => {
  const sessionKey = (id) => `talksy:session:${kind}:${id}`;
  const ownerKey = (owner) => `talksy:sessions-of:${kind}:${owner}`;

  const read = async (cookieHeader) => {
    const token = parse(cookieHeader || "")[cookieName(kind)];
    if (!token) return null;
    const id = sha256(token).toString("hex");
    const owner = await redis.get(sessionKey(id));
    return owner ? { id, owner } : null;
  };

  return {
    read,

    create: async (res, owner) => {
      const token = randomBytes(32).toString("base64url");
      const id = sha256(token).toString("hex");
      await redis
        .multi()
        .set(sessionKey(id), String(owner), "PX", ttlMs)
        .sadd(ownerKey(owner), id)
        .pexpire(ownerKey(owner), ttlMs)
        .exec();
      res.cookie(cookieName(kind), token, cookieOptions(ttlMs));
    },

    /** Ends the session of this request. Returns its ID, if there was one. */
    end: async (req, res) => {
      const session = await read(req.headers.cookie);
      if (session) {
        await redis
          .multi()
          .del(sessionKey(session.id))
          .srem(ownerKey(session.owner), session.id)
          .exec();
      }
      res.cookie(cookieName(kind), "", cookieOptions(0));
      return session?.id;
    },

    /** Ends every session of a user except one. Returns the ended IDs. */
    endOthers: async (owner, keepId) => {
      const ids = (await redis.smembers(ownerKey(owner))).filter((id) => id !== keepId);
      if (ids.length)
        await redis
          .multi()
          .del(...ids.map(sessionKey))
          .srem(ownerKey(owner), ...ids)
          .exec();
      return ids;
    },
  };
};

export const USER_SESSION_MS = 15 * 24 * 60 * 60 * 1000;
export const ADMIN_SESSION_MS = 15 * 60 * 1000;

// ------------------------------------------------------------- middleware

// Services only accept calls from the gateway or from each other.
export const internalOnly = (req, _res, next) => {
  if (!safeEqual(req.headers[INTERNAL_KEY_HEADER], env("INTERNAL_API_KEY")))
    return next(new ErrorHandler("Forbidden", 403));
  next();
};

// The gateway has already checked the session and set this header.
export const isAuthenticated = (req, _res, next) => {
  const userId = req.headers[USER_ID_HEADER];
  if (!userId)
    return next(new ErrorHandler("Please login to access this route", 401));
  req.user = userId;
  next();
};

/** Refuses to start in production with example or short secrets. */
export const assertSecrets = (...names) => {
  if (!isProduction) return;
  const weak = names.filter((name) => {
    const value = env(name);
    return value.startsWith("change_me") || value.length < 24;
  });
  if (weak.length)
    throw new Error(
      `${weak.join(", ")} must be random and at least 24 characters. Run "npm run setup".`
    );
};
