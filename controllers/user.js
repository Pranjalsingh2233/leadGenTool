const {
  userSignUpService,
  userLoginService,
  forgotPasswordService,
  resetPasswordService,
  verifyOtpService,
  resendOtpService,
} = require("../services/User/UserAuthService");
const { getUserUsageService } = require("../services/User/UserService");

const IS_PROD = process.env.NODE_ENV === "production";

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: IS_PROD,
  sameSite: IS_PROD ? "none" : "lax",
  path: "/",
  maxAge: 3 * 24 * 60 * 60 * 1000,
};

const handleControllerError = (res, error, fallbackMessage) => {
  const status = error.status || 500;
  return res.status(status).json({
    success: false,
    message: error.message || fallbackMessage,
  });
};

module.exports.userSignupController = async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const { user, token } = await userSignUpService({ username, email, password });

    res.cookie("token", token, COOKIE_OPTIONS);
    return res.status(201).json({
      success: true,
      message: "User signed up successfully",
      token,
      user,
    });
  } catch (error) {
    return handleControllerError(res, error, "Signup failed");
  }
};

module.exports.userLoginController = async (req, res) => {
  try {
    const { email, password } = req.body;
    const { user, token } = await userLoginService({ email, password });

    res.cookie("token", token, COOKIE_OPTIONS);
    return res.status(200).json({
      success: true,
      message: "User logged in successfully",
      token,
      user,
    });
  } catch (error) {
    return handleControllerError(res, error, "Login failed");
  }
};

module.exports.userLogoutController = (req, res) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: IS_PROD ? "none" : "lax",
    path: "/",
  });
  return res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
};

module.exports.forgotPasswordController = async (req, res) => {
  try {
    const { email } = req.body;
    const result = await forgotPasswordService(email);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return handleControllerError(res, error, "Failed to process forgot password");
  }
};

module.exports.resetPasswordController = async (req, res) => {
  try {
    const token = req.body.token || req.query.token;
    const { password } = req.body;
    const result = await resetPasswordService(token, password);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return handleControllerError(res, error, "Failed to reset password");
  }
};

module.exports.verifyOtpController = async (req, res) => {
  try {
    const { email, otp } = req.body;
    const { user, token } = await verifyOtpService({ email, otp });

    res.cookie("token", token, COOKIE_OPTIONS);
    return res.status(200).json({
      success: true,
      message: "Email verified successfully",
      token,
      user,
    });
  } catch (error) {
    return handleControllerError(res, error, "OTP verification failed");
  }
};

module.exports.resendOtpController = async (req, res) => {
  try {
    const { email } = req.body;
    const result = await resendOtpService({ email });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return handleControllerError(res, error, "Failed to resend OTP");
  }
};

module.exports.GetApiUsage = async (req, res) => {
  try {
    const usage = await getUserUsageService(req.user);
    return res.status(200).json({
      success: true,
      ...usage,
    });
  } catch (error) {
    console.error("[user/usage] Error:", error.message);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Failed to fetch API usage",
      ...(!error.status && { error: error.message }),
    });
  }
};
