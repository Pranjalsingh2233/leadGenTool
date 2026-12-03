const mongoose = require("mongoose");

const listSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "List name is required"],
      trim: true,
      maxlength: [100, "List name cannot exceed 100 characters"],
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: [300, "Description cannot exceed 300 characters"],
    },
    color: {
      type: String,
      trim: true,
      default: "#387ED1",
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate list names for the same user
listSchema.index({ user: 1, name: 1 }, { unique: true });

const List = mongoose.models.List || mongoose.model("List", listSchema);

module.exports = List;
