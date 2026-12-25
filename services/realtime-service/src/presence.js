const KEY = "talksy:online";
const HEARTBEAT_MS = 20_000;
const EXPIRES_MS = 60_000;

/**
 * Online users live in Redis so that every replica sees the same list.
 * Each replica keeps refreshing its own users; if a replica crashes, its
 * users drop off the list after EXPIRES_MS.
 */
export const createPresence = (redis, io) => {
  const localUsers = () =>
    new Set([...io.of("/").sockets.values()].map((socket) => socket.userId));

  const touch = (...userIds) =>
    redis.zadd(KEY, ...userIds.flatMap((id) => [Date.now(), id]));

  const list = () => redis.zrangebyscore(KEY, Date.now() - EXPIRES_MS, "+inf");

  const timer = setInterval(() => {
    const users = [...localUsers()];
    if (users.length) touch(...users).catch(() => {});
    redis.zremrangebyscore(KEY, 0, Date.now() - EXPIRES_MS).catch(() => {});
  }, HEARTBEAT_MS);

  return {
    touch,
    list,
    remove: (userId) => redis.zrem(KEY, userId),
    stop: () => clearInterval(timer),
  };
};
