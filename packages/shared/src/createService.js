import express from "express";
import { createServer } from "node:http";
import { assertSecrets, internalOnly } from "./auth.js";
import { env } from "./env.js";
import { ErrorHandler, errorMiddleware } from "./errors.js";

/** Express app with the parts every service needs: health check, body parsing, errors. */
export const createService = ({ name, port, logger, checks = {} }) => {
  assertSecrets("INTERNAL_API_KEY");

  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");

  app.get("/health", (_req, res) => {
    const results = Object.fromEntries(
      Object.entries(checks).map(([key, check]) => [key, check() ? "up" : "down"])
    );
    const healthy = !Object.values(results).includes("down");
    res.status(healthy ? 200 : 503).json({
      service: name,
      status: healthy ? "ok" : "degraded",
      ...results,
    });
  });

  const start = (onShutdown = async () => {}) => {
    app.use((_req, _res, next) => next(new ErrorHandler("Route not found", 404)));
    app.use(errorMiddleware(logger));

    const listenPort = Number(env("PORT", String(port)));
    server.listen(listenPort, () => logger.info(`Listening on port ${listenPort}`));

    const shutdown = async () => {
      logger.info("Shutting down");
      setTimeout(() => process.exit(1), 10_000).unref();
      server.close();
      server.closeIdleConnections();
      await onShutdown().catch((err) => logger.error("Shutdown error", err));
      process.exit(0);
    };
    process.once("SIGTERM", shutdown);
    process.once("SIGINT", shutdown);
  };

  /** Call after any public routes: everything below needs the internal key. */
  const protect = () => {
    app.use(internalOnly);
    app.use(express.json({ limit: "1mb" }));
  };

  return { app, server, start, protect };
};
