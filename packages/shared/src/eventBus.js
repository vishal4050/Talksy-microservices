import Redis from "ioredis";
import os from "node:os";
import { env } from "./env.js";

const STREAM = "talksy:events";
const DEAD_LETTERS = "talksy:events:dead";
const MAX_ATTEMPTS = 5;
const RETRY_AFTER_MS = 30_000;

export const createRedis = (options = {}) =>
  new Redis(env("REDIS_URL", "redis://localhost:6379"), {
    maxRetriesPerRequest: null,
    ...options,
  });

/**
 * Small event bus on Redis Streams.
 *
 * Every service reads the stream through its own consumer group, so each
 * service sees every event once, even with several replicas running. An event
 * is acknowledged only after its handler finishes; failed events are retried
 * and end up in a dead-letter stream after MAX_ATTEMPTS.
 * Delivery is "at least once", so handlers must be safe to run twice.
 */
export const createEventBus = (logger) => {
  const redis = createRedis();
  redis.on("error", (err) => logger.error(`Redis: ${err.message}`));

  let reader;
  let running = false;

  const publish = async (type, data) => {
    try {
      await redis.xadd(
        STREAM, "MAXLEN", "~", 100_000, "*",
        "type", type, "data", JSON.stringify(data)
      );
    } catch (err) {
      // The database change is already saved, so don't fail the request.
      logger.error(`Could not publish ${type}`, err);
    }
  };

  const subscribe = async (group, handlers) => {
    const consumer = `${os.hostname()}-${process.pid}`;

    const ensureGroup = async () => {
      try {
        await redis.xgroup("CREATE", STREAM, group, "0", "MKSTREAM");
      } catch (err) {
        if (!err.message.includes("BUSYGROUP")) throw err;
      }
    };

    const handle = async ([id, fields]) => {
      // Entries trimmed from the stream come back without fields.
      if (fields) {
        const event = {};
        for (let i = 0; i < fields.length; i += 2) event[fields[i]] = fields[i + 1];
        const handler = handlers[event.type];
        if (handler) {
          try {
            await handler(JSON.parse(event.data), {
              id,
              publishedAt: Number(id.split("-")[0]),
            });
          } catch (err) {
            logger.error(`Handler for ${event.type} failed, will retry`, err);
            return;
          }
        }
      }
      await redis.xack(STREAM, group, id);
    };

    const retryPending = async () => {
      const stuck = await redis.xpending(
        STREAM, group, "IDLE", RETRY_AFTER_MS, "-", "+", 50
      );
      for (const [id, , , attempts] of stuck) {
        const [entry] = await redis.xclaim(
          STREAM, group, consumer, RETRY_AFTER_MS, id
        );
        if (!entry) continue; // another replica took it
        if (attempts >= MAX_ATTEMPTS) {
          logger.error(`Event ${id} moved to ${DEAD_LETTERS}`);
          await redis.xadd(DEAD_LETTERS, "*", "group", group, "id", id, ...(entry[1] || []));
          await redis.xack(STREAM, group, id);
        } else await handle(entry);
      }
    };

    await ensureGroup();
    reader = redis.duplicate();
    reader.on("error", () => {}); // same outage is logged by the main connection
    running = true;

    (async () => {
      let lastRetry = 0;
      while (running) {
        try {
          const result = await reader.xreadgroup(
            "GROUP", group, consumer, "COUNT", 50, "BLOCK", 5000,
            "STREAMS", STREAM, ">"
          );
          for (const entry of result?.[0]?.[1] || []) await handle(entry);

          if (Date.now() - lastRetry > RETRY_AFTER_MS) {
            lastRetry = Date.now();
            await retryPending();
          }
        } catch (err) {
          if (!running) break;
          logger.error(`Event loop: ${err.message}`);
          // Redis was wiped or restarted without its data.
          if (err.message.includes("NOGROUP")) await ensureGroup().catch(() => {});
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
    })();
  };

  return {
    redis,
    publish,
    subscribe,
    isReady: () => redis.status === "ready",
    close: async () => {
      running = false;
      reader?.disconnect();
      redis.disconnect();
    },
  };
};
