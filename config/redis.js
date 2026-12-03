require("dotenv").config();
const { Redis } = require("ioredis");

const redisOptions = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: parseInt(process.env.REDIS_PORT, 10) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  lazyConnect: true,
};

const connection = new Redis(redisOptions);
const redisClient = new Redis(redisOptions);

// Prevent unhandled error event crash when Redis server is offline or in test environments
connection.on("error", (err) => {
  if (process.env.NODE_ENV !== "test") {
    console.warn(`[Redis connection warning]: ${err.message}`);
  }
});

redisClient.on("error", (err) => {
  if (process.env.NODE_ENV !== "test") {
    console.warn(`[Redis client warning]: ${err.message}`);
  }
});

const redisExport = {
  ...redisOptions,
  connection,
  redisClient,
  redisOptions,
};

module.exports = redisExport;
