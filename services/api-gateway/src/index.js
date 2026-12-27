import {
  ErrorHandler,
  INTERNAL_KEY_HEADER,
  USER_ID_HEADER,
  USER_SESSION_MS,
  createLogger,
  createRedis,
  createService,
  createSessions,
  env,
  envList,
  serviceUrls,
} from "@talksy/shared";
import cors from "cors";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { createProxyMiddleware } from "http-proxy-middleware";
import { RedisStore } from "rate-limit-redis";

const logger = createLogger("api-gateway");
const redis = createRedis();
redis.on("error", (err) => logger.error(`Redis: ${err.message}`));
const sessions = createSessions(redis, "user", USER_SESSION_MS);

const { app, server, start } = createService({
  name: "api-gateway",
  port: 3000,
  logger,
  checks: { redis: () => redis.status === "ready" },
});

const allowedOrigins = envList("CLIENT_URL", "http://localhost:5173");
const isAllowedOrigin = (origin) => !origin || allowedOrigins.includes(origin);

// Number of proxies in front of the gateway (nginx, a load balancer...).
app.set("trust proxy", Number(env("TRUST_PROXY", "0")));

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true,
  })
);

// Stops other websites from sending requests with a visitor's login cookie.
app.use((req, _res, next) => {
  if (!isAllowedOrigin(req.headers.origin))
    return next(new ErrorHandler("Origin not allowed", 403));
  next();
});

// ---------------------------------------------------------------- proxying

// Services trust these two headers, so whatever the client sent is replaced.
const setTrustedHeaders = (req) => {
  delete req.headers[USER_ID_HEADER];
  req.headers[INTERNAL_KEY_HEADER] = env("INTERNAL_API_KEY");
  // Node has already answered "Expect: 100-continue".
  delete req.headers.expect;
};

app.use((req, _res, next) => {
  setTrustedHeaders(req);
  next();
});

const proxyTo = (target, options = {}) =>
  createProxyMiddleware({
    target,
    changeOrigin: true,
    xfwd: true,
    // Express strips the mount path, services expect the full URL.
    pathRewrite: (_path, req) => req.originalUrl,
    on: {
      error: (err, req, res) => {
        logger.error(`${req.method} ${req.url} -> ${target}: ${err.message}`);
        if (!res.writeHead) return res.destroy?.(); // websocket
        if (res.headersSent) return res.end();
        res.writeHead(503, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            success: false,
            message: "Service unavailable, please try again",
          })
        );
      },
    },
    ...options,
  });

const requireUser = async (req, _res, next) => {
  try {
    const session = await sessions.read(req.headers.cookie);
    if (!session)
      return next(new ErrorHandler("Please login to access this route", 401));
    req.headers[USER_ID_HEADER] = session.owner;
    next();
  } catch (err) {
    next(err);
  }
};

// Counted in Redis, so the limits also hold with several gateway copies.
const limiter = (name, windowMs, limit) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    store: new RedisStore({
      prefix: `talksy:rate:${name}:`,
      sendCommand: (...args) => redis.call(...args),
    }),
    message: {
      success: false,
      message: "Too many attempts, please try again later",
    },
  });

const authLimiter = limiter("auth", 15 * 60_000, Number(env("AUTH_RATE_LIMIT", "30")));
const apiLimiter = limiter("api", 60_000, Number(env("API_RATE_LIMIT", "600")));

const toUser = proxyTo(serviceUrls.user());
const toChat = proxyTo(serviceUrls.chat());
const toMessage = proxyTo(serviceUrls.message());
const toMedia = proxyTo(serviceUrls.media());
const toAdmin = proxyTo(serviceUrls.admin());
const toRealtime = proxyTo(serviceUrls.realtime());

// ----------------------------------------------------------------- routes

app.get("/", (_req, res) => res.json({ name: "Talksy API", status: "ok" }));

app.use("/api", apiLimiter);

// Everything that takes a password or a code, or sends one.
app.use(
  [
    "login", "new", "upgrade", "backup", "password", "recover", "recovery",
    "signup-code", "forgot", "reset", "contact", "contact-code",
  ].map((path) => `/api/v1/user/${path}`),
  authLimiter
);
app.use("/api/v1/admin/verify", authLimiter);

app.use(
  [
    "login", "new", "upgrade", "recover", "logout",
    "signup-code", "identify", "forgot", "reset",
  ].map((path) => `/api/v1/user/${path}`),
  toUser
);
app.use("/api/v1/user", requireUser, toUser);

app.use("/api/v1/chat/message", requireUser, toMessage);
app.use("/api/v1/chat", requireUser, toChat);

app.use("/api/v1/admin", toAdmin); // checks its own admin cookie

app.use("/media", toMedia);
app.use("/socket.io", toRealtime);

server.on("upgrade", (req, socket, head) => {
  // CORS does not apply to websockets, so the origin is checked here too.
  if (!req.url.startsWith("/socket.io/") || !isAllowedOrigin(req.headers.origin))
    return socket.destroy();
  setTrustedHeaders(req);
  req.originalUrl = req.url;
  toRealtime.upgrade(req, socket, head);
});

start(async () => redis.disconnect());
