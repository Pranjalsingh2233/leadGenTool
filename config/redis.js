const Redis = require("ioredis");
const logger = require("../utils/logger");

let hasLoggedConnectionWarning = false;

const commonOptions = {
  maxRetriesPerRequest: 1,
  connectTimeout: 2000,
  enableOfflineQueue: false,
  retryStrategy(times) {
    // Back off up to 30 seconds so local dev without Redis stays quiet
    return Math.min(times * 1000, 30000);
  },
};

const createRedisClient = () => {
  if (process.env.REDIS_URL) {
    const url = process.env.REDIS_URL.trim();
    return new Redis(url, {
      ...commonOptions,
      ...(url.startsWith("rediss://") && { tls: {} }),
    });
  }

  return new Redis({
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    ...commonOptions,
  });
};

const redisClient = createRedisClient();

redisClient.on("ready", () => {
  hasLoggedConnectionWarning = false;
  logger.info("Connected to Redis");
});

redisClient.on("error", (err) => {
  if (!hasLoggedConnectionWarning) {
    hasLoggedConnectionWarning = true;
    logger.warn(`Redis unavailable (running without search cache): ${err.message}`);
  }
});

/**
 * Safely read and parse a cached JSON value. Fails open (returns null) if Redis is offline.
 */
const getCache = async (key) => {
  try {
    if (!redisClient || redisClient.status !== "ready") return null;
    const raw = await redisClient.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    logger.warn(`[redis/getCache] Error: ${err.message}`);
    return null;
  }
};

/**
 * Safely serialize and store a value in Redis with TTL (default 24 hours). Fails open.
 */
const setCache = async (key, value, ttlSeconds = 86400) => {
  try {
    if (!redisClient || redisClient.status !== "ready") return false;
    await redisClient.set(key, JSON.stringify(value), "EX", ttlSeconds);
    return true;
  } catch (err) {
    logger.warn(`[redis/setCache] Error: ${err.message}`);
    return false;
  }
};

const deleteCache = async (key) => {
  try {
    if (!redisClient || redisClient.status !== "ready") return false;
    await redisClient.del(key);
    return true;
  } catch (err) {
    logger.warn(`[redis/deleteCache] Error: ${err.message}`);
    return false;
  }
};

module.exports = {
  redisClient,
  getCache,
  setCache,
  deleteCache,
};
