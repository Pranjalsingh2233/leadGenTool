const {
  getListsService,
  createListService,
  updateListService,
  deleteListService,
  addLeadsToListService,
  removeLeadsFromListService,
} = require("../services/List/ListService");
const logger = require("../utils/logger");

const handleListError = (res, error, logTag, fallbackMessage) => {
  logger.error(`${logTag} Error:`, error.message);
  return res.status(error.status || 500).json({
    success: false,
    message: error.status ? error.message : fallbackMessage,
    ...(!error.status && { error: error.message }),
  });
};

module.exports.getListsController = async (req, res) => {
  try {
    const result = await getListsService(req.user?._id);
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    return handleListError(res, error, "[lists/get]", "Failed to fetch lists");
  }
};

module.exports.createListController = async (req, res) => {
  try {
    const list = await createListService(req.user?._id, req.body);
    return res.status(201).json({ success: true, list });
  } catch (error) {
    return handleListError(res, error, "[lists/create]", "Failed to create list");
  }
};

module.exports.updateListController = async (req, res) => {
  try {
    const list = await updateListService(req.user?._id, req.params.id, req.body);
    return res.status(200).json({ success: true, list });
  } catch (error) {
    return handleListError(res, error, "[lists/update]", "Failed to update list");
  }
};

module.exports.deleteListController = async (req, res) => {
  try {
    const result = await deleteListService(req.user?._id, req.params.id);
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    return handleListError(res, error, "[lists/delete]", "Failed to delete list");
  }
};

module.exports.addLeadsToListController = async (req, res) => {
  try {
    const result = await addLeadsToListService(
      req.user?._id,
      req.params.id,
      req.body.leadIds
    );
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    return handleListError(res, error, "[lists/addLeads]", "Failed to add leads to list");
  }
};

module.exports.removeLeadsFromListController = async (req, res) => {
  try {
    const result = await removeLeadsFromListService(
      req.user?._id,
      req.params.id,
      req.body.leadIds
    );
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    return handleListError(res, error, "[lists/removeLeads]", "Failed to remove leads from list");
  }
};
