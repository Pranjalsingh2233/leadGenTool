const User = require("../models/user");
require("dotenv").config();
const jwt = require("jsonwebtoken");

module.exports.userVerification = (req, res) => {
  const authHeader = req.headers.authorization;
  let token = null;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    const candidate = authHeader.split(" ")[1]?.trim().replace(/^"|"$/g, "");
    if (candidate && candidate !== "undefined" && candidate !== "null") {
      token = candidate;
    }
  }

  if (!token && req.cookies?.token) {
    const candidate = String(req.cookies.token).trim().replace(/^"|"$/g, "");
    if (candidate && candidate !== "undefined" && candidate !== "null") {
      token = candidate;
    }
  }

  if (!token) {
    return res.status(401).json({ success: false, message: "No token provided" });
  }

  jwt.verify(token, process.env.TOKEN_KEY, async (err, data) => {
    if (err) {
      // Fallback to cookie if bearer token check failed
      if (req.cookies?.token && req.cookies.token !== token) {
        jwt.verify(req.cookies.token, process.env.TOKEN_KEY, async (err2, data2) => {
          if (err2) return res.status(401).json({ success: false });
          const user = await User.findById(data2.id);
          if (user) {
            return res.status(200).json({
              success: true,
              user: {
                id: user._id,
                username: user.username,
                email: user.email,
                credits: user.credits,
                plan: user.plan,
                planCreditsLimit: user.planCreditsLimit,
                emailVerifiedAt: user.emailVerifiedAt ?? null,
              },
            });
          }
          return res.status(404).json({ success: false });
        });
      } else {
        return res.status(401).json({ success: false });
      }
    } else {
      const user = await User.findById(data.id);
      if (user)
        return res.status(200).json({
          success: true,
          user: {
            id: user._id,
            username: user.username,
            email: user.email,
            credits: user.credits,
            plan: user.plan,
            planCreditsLimit: user.planCreditsLimit,
            emailVerifiedAt: user.emailVerifiedAt ?? null,
          },
        });
      else return res.status(404).json({ success: false });
    }
  });
};
