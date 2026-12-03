const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const paymentRecordSchema = new mongoose.Schema(
  {
    paymentId: { type: String, required: true }, // Gateway payment ID (e.g., pay_... or Stripe ch_...)
    orderId: { type: String }, // Gateway order ID (e.g., order_...)
    amount: { type: Number, required: true }, // Amount in currency unit (e.g. ₹499 or $29)
    currency: { type: String, default: "INR" },
    creditsAdded: { type: Number, required: true },
    plan: { type: String }, // e.g. "Pro Monthly" or "1000 Credits Pack"
    status: {
      type: String,
      enum: ["succeeded", "failed", "refunded", "pending"],
      default: "succeeded",
    },
    paidAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const userSchema = new mongoose.Schema(
  {
    // ── Authentication & Identity ───────────────────────────────
    email: {
      type: String,
      required: [true, "Your email address is required"],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    username: {
      type: String,
      required: [true, "Your username is required"],
      trim: true,
    },
    password: {
      type: String,
      required: [true, "Your password is required"],
    },
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },

    // ── Credits & Usage Tracking ────────────────────────────────
    credits: {
      type: Number,
      default: 50, // Free credits granted on sign up
      min: [0, "Credits cannot be negative"],
    },
    totalCreditsUsed: {
      type: Number,
      default: 0,
    },
    totalSearches: {
      type: Number,
      default: 0,
    },

    // ── Plan & Subscription ─────────────────────────────────────
    plan: {
      type: String,
      enum: ["Free", "Starter", "Pro", "Enterprise"],
      default: "Free",
    },
    planCreditsLimit: {
      type: Number,
      default: 50, // Max monthly allowance for plan (e.g. 5000 for Pro)
    },
    subscriptionStatus: {
      type: String,
      enum: ["inactive", "trialing", "active", "past_due", "canceled"],
      default: "inactive",
    },
    subscriptionId: {
      type: String, // e.g. sub_... from Razorpay/Stripe
      default: null,
    },
    razorpayCustomerId: {
      type: String, // e.g. cust_... from Razorpay
      default: null,
      index: true,
    },
    currentPeriodEnd: {
      type: Date, // When the subscription or monthly billing cycle resets
      default: null,
    },

    // ── Payment History ─────────────────────────────────────────
    payments: [paymentRecordSchema],

    // ── Account State & Verification ────────────────────────────
    isActive: {
      type: Boolean,
      default: true,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    otp: {
      type: String,
      default: null,
    },
    otpExpiresAt: {
      type: Date,
      default: null,
    },
    otpLastSentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true, // Automatically manages createdAt and updatedAt
  }
);

// ── Hash password before saving (only if modified) ──────────────
userSchema.pre("save", async function () {
  if (!this.isModified("password")) {
    return;
  }
  this.password = await bcrypt.hash(this.password, 12);
});

// ── Helper Method: Deduct Credits ───────────────────────────────
userSchema.methods.deductCredits = async function (amount) {
  if (this.credits < amount) {
    throw new Error("Insufficient credits");
  }
  this.credits -= amount;
  this.totalCreditsUsed += amount;
  this.totalSearches += 1;
  return this.save();
};

// ── Helper Method: Add Credits after Payment ────────────────────
userSchema.methods.addCredits = async function (amount, paymentData = null) {
  this.credits += amount;
  if (paymentData) {
    this.payments.push({
      paymentId: paymentData.paymentId,
      orderId: paymentData.orderId,
      amount: paymentData.amount,
      currency: paymentData.currency || "INR",
      creditsAdded: amount,
      plan: paymentData.plan || this.plan,
      status: paymentData.status || "succeeded",
      paidAt: new Date(),
    });
  }
  return this.save();
};

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
