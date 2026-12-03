const mongoose = require("mongoose");
const List = require("../../models/list");
const Lead = require("../../models/savedLead");
const ExpressError = require("../../utils/expressError");

const getListsService = async (userId) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  const [lists, counts] = await Promise.all([
    List.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    Lead.aggregate([
      { $match: { user: userId } },
      { $unwind: "$listIds" },
      { $group: { _id: "$listIds", count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  const formatted = lists.map((list) => ({
    ...list,
    leadCount: countMap.get(String(list._id)) || 0,
  }));

  return {
    count: formatted.length,
    lists: formatted,
  };
};

const createListService = async (userId, { name, description = "", color = "#387ED1" }) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  if (!name || !String(name).trim()) {
    throw new ExpressError(400, "List name is required");
  }

  try {
    const list = await List.create({
      name: String(name).trim(),
      description: String(description).trim(),
      color,
      user: userId,
    });

    return { ...list.toObject(), leadCount: 0 };
  } catch (error) {
    if (error.code === 11000) {
      throw new ExpressError(409, "A list with this name already exists");
    }
    throw error;
  }
};

const updateListService = async (userId, listId, { name, description, color }) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  if (!mongoose.Types.ObjectId.isValid(listId)) {
    throw new ExpressError(400, "Invalid list ID");
  }

  const updates = {};
  if (name !== undefined) {
    if (!String(name).trim()) {
      throw new ExpressError(400, "List name cannot be empty");
    }
    updates.name = String(name).trim();
  }
  if (description !== undefined) updates.description = String(description).trim();
  if (color !== undefined) updates.color = color;

  try {
    const list = await List.findOneAndUpdate(
      { _id: listId, user: userId },
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!list) {
      throw new ExpressError(404, "List not found");
    }

    return list;
  } catch (error) {
    if (error.code === 11000) {
      throw new ExpressError(409, "A list with this name already exists");
    }
    throw error;
  }
};

const deleteListService = async (userId, listId) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  if (!mongoose.Types.ObjectId.isValid(listId)) {
    throw new ExpressError(400, "Invalid list ID");
  }

  const list = await List.findOneAndDelete({ _id: listId, user: userId });
  if (!list) {
    throw new ExpressError(404, "List not found");
  }

  await Lead.updateMany(
    { user: userId, listIds: list._id },
    { $pull: { listIds: list._id } }
  );

  return { message: "List deleted successfully" };
};

const addLeadsToListService = async (userId, listId, leadIds) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  if (!mongoose.Types.ObjectId.isValid(listId)) {
    throw new ExpressError(400, "Invalid list ID");
  }
  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    throw new ExpressError(400, "leadIds array is required");
  }

  const list = await List.findOne({ _id: listId, user: userId });
  if (!list) {
    throw new ExpressError(404, "List not found");
  }

  const result = await Lead.updateMany(
    { _id: { $in: leadIds }, user: userId },
    { $addToSet: { listIds: list._id } }
  );

  return {
    modifiedCount: result.modifiedCount,
    message: "Leads added to list",
  };
};

const removeLeadsFromListService = async (userId, listId, leadIds) => {
  if (!userId) {
    throw new ExpressError(401, "Unauthorized");
  }

  if (!mongoose.Types.ObjectId.isValid(listId)) {
    throw new ExpressError(400, "Invalid list ID");
  }
  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    throw new ExpressError(400, "leadIds array is required");
  }

  const result = await Lead.updateMany(
    { _id: { $in: leadIds }, user: userId },
    { $pull: { listIds: listId } }
  );

  return {
    modifiedCount: result.modifiedCount,
    message: "Leads removed from list",
  };
};

module.exports = {
  getListsService,
  createListService,
  updateListService,
  deleteListService,
  addLeadsToListService,
  removeLeadsFromListService,
};
