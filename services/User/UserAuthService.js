const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const User = require("../../models/user");
const ExpressError = require("../../utils/expressError");
const { createSecretToken } = require("../../utils/secretToken");
const { formatSafeUser, getUserByEmail } = require("./UserService");
const emailService = require("../emailService/emailService");
const logger = require("../../utils/logger");

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds

const generateOtp = () => String(crypto.randomInt(100000, 1000000));

const sendVerificationOtpEmail = async (email, username, otp) => {
  const subject = "Verify your email address - LeadGen Pro";
  const htmlContent = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Email Verification</title>
      <style>
        body { font-family: 'Helvetica Neue', Arial, sans-serif; background-color: #f8f9fa; margin: 0; padding: 20px; }
        .card { max-width: 500px; margin: 30px auto; background: #ffffff; padding: 30px; border-radius: 8px; border: 1px solid #e0e0e0; }
        .otp-box { text-align: center; margin: 25px 0; }
        .otp-code { display: inline-block; font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #387ED1; background: #f0f4f8; padding: 12px 24px; border-radius: 6px; }
        .footer { margin-top: 25px; font-size: 12px; color: #888; text-align: center; }
      </style>
    </head>
    <body>
      <div class="card">
        <h2>Verify Your Email</h2>
        <p>Hi ${username || "there"},</p>
        <p>Thank you for signing up with LeadGen Pro. Use this 6-digit verification code to verify your email:</p>
        <div class="otp-box">
          <span class="otp-code">${otp}</span>
        </div>
        <p>This code is valid for 10 minutes. If you did not request this, please ignore this email.</p>
        <div class="footer">&copy; ${new Date().getFullYear()} LeadGen Pro. All rights reserved.</div>
      </div>
    </body>
    </html>
  `;

  return await emailService(email, subject, htmlContent);
};

// ── Signup ────────────────────────────────────────────────────────────────────
const userSignUpService = async ({ username, email, password }) => {
  if (!username || !email || !password) {
    throw new ExpressError(400, "Username, email, and password are required");
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    throw new ExpressError(409, "Email already registered");
  }

  const otp = generateOtp();
  const now = new Date();

  const user = await User.create({
    username: String(username).trim(),
    email: normalizedEmail,
    password, // hashed automatically by User pre-save hook
    otp,
    otpExpiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
    otpLastSentAt: now,
  });

  // Non-fatal OTP email dispatch
  try {
    await sendVerificationOtpEmail(normalizedEmail, user.username, otp);
  } catch (emailErr) {
    logger.warn("Failed to send verification OTP email:", emailErr.message);
  }

  const token = createSecretToken(user._id);

  return {
    user: formatSafeUser(user),
    token,
  };
};

// ── Login ─────────────────────────────────────────────────────────────────────
const userLoginService = async ({ email, password }) => {
  if (!email || !password) {
    throw new ExpressError(400, "Email and password are required");
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    throw new ExpressError(401, "Invalid email or password");
  }

  const isPasswordCorrect = await bcrypt.compare(password, user.password);
  if (!isPasswordCorrect) {
    throw new ExpressError(401, "Invalid email or password");
  }

  if (!user.isActive) {
    throw new ExpressError(403, "Your account is not active. Please contact support.");
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = createSecretToken(user._id);

  return {
    user: formatSafeUser(user),
    token,
  };
};

// ── Forgot Password ───────────────────────────────────────────────────────────
const forgotPasswordService = async (email) => {
  if (!email) {
    throw new ExpressError(400, "Email is required");
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = await getUserByEmail(normalizedEmail);
  if (!user) {
    throw new ExpressError(404, "No user exists with given email");
  }

  const resetSecret = process.env.PASSWORD_RESET_JWT_SECRET || process.env.TOKEN_KEY;
  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";

  const passwordResetToken = jwt.sign(
    { email: user.email, userId: user._id },
    resetSecret,
    { expiresIn: "10m" }
  );

  const resetLink = `${frontendUrl}/reset-password?token=${passwordResetToken}`;
  const htmlContent = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Password Reset</title>
      <style>
        body { font-family: 'Helvetica Neue', Arial, sans-serif; background-color: #f8f9fa; margin: 0; padding: 20px; }
        .container { max-width: 600px; margin: 40px auto; background-color: #ffffff; padding: 40px; border-radius: 6px; border: 1px solid #e0e0e0; }
        .btn { display: inline-block; padding: 12px 25px; font-size: 16px; font-weight: 600; color: #ffffff !important; background-color: #387ED1; text-decoration: none; border-radius: 5px; }
        .footer { margin-top: 30px; font-size: 13px; color: #868e96; text-align: center; }
      </style>
    </head>
    <body>
      <div class="container">
        <h2>Password Reset Request</h2>
        <p>Hi ${user.username},</p>
        <p>We received a request to reset your password. Click the button below to set a new password:</p>
        <p><a href="${resetLink}" class="btn">Reset Password</a></p>
        <p>This link is valid for 10 minutes. If you did not request a password reset, you can safely ignore this email.</p>
        <div class="footer">&copy; ${new Date().getFullYear()} LeadGen Pro. All rights reserved.</div>
      </div>
    </body>
    </html>
  `;

  await emailService(user.email, "Password Reset - LeadGen Pro", htmlContent);

  return {
    message: "Password reset link sent to your email",
  };
};

// ── Reset Password ────────────────────────────────────────────────────────────
const resetPasswordService = async (token, password) => {
  if (!token || !password) {
    throw new ExpressError(400, "Reset token and new password are required");
  }
  if (String(password).length < 6) {
    throw new ExpressError(400, "Password must be at least 6 characters");
  }

  const resetSecret = process.env.PASSWORD_RESET_JWT_SECRET || process.env.TOKEN_KEY;
  let decoded;
  try {
    decoded = jwt.verify(token, resetSecret);
  } catch (err) {
    throw new ExpressError(400, "Invalid or expired password reset link");
  }

  const user = await getUserByEmail(decoded.email);
  if (!user) {
    throw new ExpressError(400, "Invalid password reset link");
  }

  const passwordChangedBase = user.passwordChangedAt || user.createdAt;
  if (passwordChangedBase) {
    const changedAtInSeconds = Math.floor(new Date(passwordChangedBase).getTime() / 1000);
    if (changedAtInSeconds > decoded.iat) {
      throw new ExpressError(400, "Reset link has already been used or invalidated");
    }
  }

  user.password = password; // hashed automatically by User pre-save hook
  user.passwordChangedAt = new Date();
  await user.save();

  return {
    message: "Password reset successfully",
  };
};

// ── Verify OTP ────────────────────────────────────────────────────────────────
const verifyOtpService = async ({ email, otp }) => {
  if (!email || !otp) {
    throw new ExpressError(400, "Email and OTP are required");
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = await getUserByEmail(normalizedEmail);
  if (!user) {
    throw new ExpressError(404, "No user found with given email");
  }

  if (user.emailVerifiedAt) {
    throw new ExpressError(400, "Email is already verified");
  }

  if (!user.otp || !user.otpExpiresAt || new Date(user.otpExpiresAt) < new Date()) {
    throw new ExpressError(400, "OTP has expired. Please request a new one.");
  }

  if (String(user.otp).trim() !== String(otp).trim()) {
    throw new ExpressError(400, "Invalid OTP code");
  }

  user.emailVerifiedAt = new Date();
  user.otp = null;
  user.otpExpiresAt = null;
  await user.save();

  const token = createSecretToken(user._id);

  return {
    user: formatSafeUser(user),
    token,
  };
};

// ── Resend OTP ────────────────────────────────────────────────────────────────
const resendOtpService = async ({ email }) => {
  if (!email) {
    throw new ExpressError(400, "Email is required");
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = await getUserByEmail(normalizedEmail);
  if (!user) {
    throw new ExpressError(404, "No user found with given email");
  }

  if (user.emailVerifiedAt) {
    throw new ExpressError(400, "Email is already verified");
  }

  if (
    user.otpLastSentAt &&
    Date.now() - new Date(user.otpLastSentAt).getTime() < OTP_RESEND_COOLDOWN_MS
  ) {
    throw new ExpressError(429, "Please wait 60 seconds before requesting a new OTP");
  }

  const otp = generateOtp();
  const now = new Date();
  user.otp = otp;
  user.otpExpiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);
  user.otpLastSentAt = now;
  await user.save();

  await sendVerificationOtpEmail(normalizedEmail, user.username, otp);

  return {
    message: "A new verification code has been sent to your email",
  };
};

module.exports = {
  userSignUpService,
  userLoginService,
  forgotPasswordService,
  resetPasswordService,
  verifyOtpService,
  resendOtpService,
};
