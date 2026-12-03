const mongoose = require("mongoose");

const apiUsageSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    endpoint: {
      type: String,
      default: "/lead/search",
    },
    keyword: {
      type: String,
      trim: true,
    },
    location: {
      type: String,
      trim: true,
    },
    resultsCount: {
      type: Number,
      default: 0,
    },
    creditsUsed: {
      type: Number,
      default: 1,
    },
    apiCost: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

apiUsageSchema.index({ user: 1, createdAt: -1 });

const ApiUsage = mongoose.models.ApiUsage || mongoose.model("ApiUsage", apiUsageSchema);

module.exports = ApiUsage;
