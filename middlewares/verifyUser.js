const User = require("../models/user");
require("dotenv").config();
const jwt = require("jsonwebtoken");

module.exports.userVerification = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    let token = null;

    if (authHeader && authHeader.startsWith("Bearer ")) {
      const candidate = authHeader.split(" ")[1]?.trim().replace(/^"|"$/g, "");
      if (candidate && candidate !== "undefined" && candidate !== "null") {
        token = candidate;
      }
    }

    // Fallback to cookie if no valid bearer token was provided in header
    if (!token && req.cookies?.token) {
      const candidate = String(req.cookies.token).trim().replace(/^"|"$/g, "");
      if (candidate && candidate !== "undefined" && candidate !== "null") {
        token = candidate;
      }
    }

    if (!token) {
      return res
        .status(401)
        .json({ success: false, message: "Not authenticated. Please log in." });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.TOKEN_KEY);
    } catch (jwtErr) {
      // If header token was invalid, try cookie as fallback
      if (req.cookies?.token && req.cookies.token !== token) {
        try {
          decoded = jwt.verify(req.cookies.token, process.env.TOKEN_KEY);
        } catch (cookieErr) {
          return res
            .status(401)
            .json({ success: false, message: "Session expired or invalid. Please log in again." });
        }
      } else {
        return res
          .status(401)
          .json({ success: false, message: "Session expired or invalid. Please log in again." });
      }
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res
        .status(401)
        .json({ success: false, message: "User not found. Please log in again." });
    }
    req.user = user;
    next();
  } catch (err) {
    return res
      .status(401)
      .json({ success: false, message: "Not authenticated" });
  }
};
