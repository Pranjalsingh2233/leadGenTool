const User = require("../../models/user");
const ApiUsage = require("../../models/apiUsage");
const ExpressError = require("../../utils/expressError");

const formatSafeUser = (user) => ({
  id: user._id,
  username: user.username,
  email: user.email,
  role: user.role,
  credits: user.credits,
  plan: user.plan,
  planCreditsLimit: user.planCreditsLimit,
  isActive: user.isActive,
  emailVerifiedAt: user.emailVerifiedAt ?? null,
  lastLoginAt: user.lastLoginAt ?? null,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const getUserById = async (userId) => {
  return await User.findById(userId);
};

const getUserByEmail = async (email) => {
  const normalized = String(email).trim().toLowerCase();
  return await User.findOne({ email: normalized });
};

const updateUser = async (userId, data) => {
  return await User.findByIdAndUpdate(userId, { $set: data }, { new: true });
};

const getMyAccountService = async (userId) => {
  const user = await getUserById(userId);
  if (!user) {
    throw new ExpressError(404, "User not found");
  }
  return formatSafeUser(user);
};

const updateMyAccountService = async (userId, data = {}) => {
  const user = await getUserById(userId);
  if (!user) {
    throw new ExpressError(404, "User not found");
  }

  const updates = {};
  if (data.username !== undefined) {
    if (typeof data.username !== "string" || !data.username.trim()) {
      throw new ExpressError(400, "Username cannot be empty");
    }
    updates.username = data.username.trim();
  }

  if (Object.keys(updates).length === 0) {
    throw new ExpressError(400, "At least one valid field is required");
  }

  const updatedUser = await updateUser(userId, updates);
  return formatSafeUser(updatedUser);
};

const getUserUsageService = async (user) => {
  if (!user) {
    throw new ExpressError(401, "Unauthorized");
  }

  const now = new Date();
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  const [monthlyAgg, totalCostAgg, recentLogs] = await Promise.all([
    ApiUsage.aggregate([
      {
        $match: {
          user: user._id,
          createdAt: { $gte: sixMonthsAgo },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: "$createdAt" },
            month: { $month: "$createdAt" },
          },
          calls: { $sum: 1 },
          credits: { $sum: "$creditsUsed" },
          cost: { $sum: "$apiCost" },
        },
      },
    ]),
    ApiUsage.aggregate([
      { $match: { user: user._id } },
      { $group: { _id: null, totalCost: { $sum: "$apiCost" } } },
    ]),
    ApiUsage.find({ user: user._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthlyMap = new Map(
    monthlyAgg.map((item) => [`${item._id.year}-${item._id.month}`, item])
  );

  const monthlyUsage = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${d.getMonth() + 1}`;
    const found = monthlyMap.get(key);
    monthlyUsage.push({
      month: monthNames[d.getMonth()],
      calls: found ? found.calls : 0,
      credits: found ? found.credits : 0,
      cost: found ? Number(found.cost.toFixed(4)) : 0,
    });
  }

  const totalCost = totalCostAgg[0]?.totalCost ?? 0;

  return {
    summary: {
      creditsRemaining: user.credits ?? 0,
      totalCreditsUsed: user.totalCreditsUsed ?? 0,
      totalSearches: user.totalSearches ?? 0,
      plan: user.plan || "Free",
      planCreditsLimit: user.planCreditsLimit ?? 50,
      totalCost: Number(totalCost.toFixed(4)),
    },
    monthlyUsage,
    recentLogs,
  };
};

module.exports = {
  formatSafeUser,
  getUserById,
  getUserByEmail,
  updateUser,
  getMyAccountService,
  updateMyAccountService,
  getUserUsageService,
};
