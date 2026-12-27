const express = require("express");
const app = express();
const mongoose = require("mongoose");
const cors = require("cors");
const cookie = require("cookie-parser");
const rateLimit = require("express-rate-limit");
require("dotenv").config();
const routes = require("./routes/index");
const logger = require("./utils/logger");

main()
  .then(() => logger.info("Connected to DB"))
  .catch((err) => logger.info("Connection to DB failed=>", err));

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
}

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:3000")
  .split(",")
  .map((url) => url.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.set("trust proxy", 1);
app.use(
  cors({
    credentials: true,
    origin(origin, callback) {
      // Allow non-browser clients (health monitors, curl, server-to-server)
      if (!origin) return callback(null, true);
      const normalizedOrigin = origin.trim().replace(/\/+$/, "");
      return callback(null, allowedOrigins.includes(normalizedOrigin));
    },
  })
);
app.use(cookie());
app.use(express.json({ limit: "10mb" }));

// ── Health Monitor Endpoints (before rate limiters) ───────────────────────────
app.get(["/health", "/api/health"], (req, res) => {
  res.status(200).json({ status: "ok" });
});

// ── Rate Limiters ─────────────────────────────────────────────────────────────
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 200,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests from this IP, please try again after 15 minutes.",
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts. Please try again after 15 minutes.",
  },
});

const searchLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Search rate limit exceeded. Please wait a minute before searching again.",
  },
});

app.use("/api", apiLimiter);
app.use(
  [
    "/api/user/login",
    "/api/user/signup",
    "/api/user/forgot-password",
    "/api/user/reset-password",
    "/api/user/verify-otp",
    "/api/user/resend-otp",
  ],
  authLimiter
);
app.use("/api/lead/search", searchLimiter);

app.use("/api", routes);

app.get("/", (req, res) => {
  res.send("hello from server");
});

app.use((err, req, res, next) => {
  let { status = 500, message = "SOME ERROR" } = err;
  res.status(status).json({ success: false, message });
});

app.listen(process.env.PORT, () =>
  logger.info(`Server listening on port ${process.env.PORT}`)
);
