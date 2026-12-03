const {
  userSignupController,
  userLoginController,
  userLogoutController,
  forgotPasswordController,
  resetPasswordController,
  verifyOtpController,
  resendOtpController,
  GetApiUsage,
} = require("../controllers/user");
const { userVerification } = require("../middlewares/authMiddleware");
const { userVerification: protectRoute } = require("../middlewares/verifyUser");
const router = require("express").Router();

router.post("/signup", userSignupController);
router.post("/login", userLoginController);
router.post("/logout", userLogoutController);
router.post("/forgot-password", forgotPasswordController);
router.post("/reset-password", resetPasswordController);
router.post("/verify-otp", verifyOtpController);
router.post("/resend-otp", resendOtpController);

router.post("/", userVerification);
router.get("/usage", protectRoute, GetApiUsage);

module.exports = router;
