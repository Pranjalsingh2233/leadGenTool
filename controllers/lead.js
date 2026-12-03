const {
  searchLeadsService,
  getCountriesService,
  getStatesService,
} = require("../services/Lead/LeadSearchService");
const {
  saveLeadsService,
  getSavedLeadsService,
  updateSavedLeadService,
  deleteSavedLeadService,
} = require("../services/Lead/SavedLeadService");
const logger = require("../utils/logger");

module.exports.searchLeadController = async (req, res) => {
  try {
    const result = await searchLeadsService(req.user, req.body);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    logger.error("[lead/search] Error:", error.message);

    if (error.response) {
      return res.status(error.response.status).json({
        success: false,
        message: "DataForSEO API error",
        details: error.response.data,
      });
    }

    if (error.status) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        ...(error.statusCode !== undefined && { statusCode: error.statusCode }),
      });
    }

    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

module.exports.saveLeadsController = async (req, res) => {
  try {
    const result = await saveLeadsService(req.user?._id, req.body);
    return res.status(201).json({
      success: true,
      ...result,
    });
  } catch (error) {
    logger.error("[lead/save] Error:", error.message);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Internal server error",
      ...(!error.status && { error: error.message }),
    });
  }
};

module.exports.getAllCountryController = async (req, res) => {
  try {
    const allCountry = await getCountriesService();
    return res.status(200).json({ success: true, data: allCountry });
  } catch (error) {
    logger.error(`[lead/country] Error: ${error.message}`);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Internal server error",
      ...(!error.status && { error: error.message }),
    });
  }
};

module.exports.getAllStateController = async (req, res) => {
  try {
    const allLocations = await getStatesService(req.query.countryCode);
    return res.status(200).json({ success: true, data: allLocations });
  } catch (error) {
    logger.error("[lead/state] Error:", error.message);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Internal server error",
      ...(!error.status && { error: error.message }),
    });
  }
};

module.exports.getSavedLeadsController = async (req, res) => {
  try {
    const result = await getSavedLeadsService(req.user?._id, {
      listId: req.query.listId,
    });
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    logger.error("[lead/saved] GET Error:", error.message);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Internal server error",
      ...(!error.status && { error: error.message }),
    });
  }
};

module.exports.updateSavedLeadController = async (req, res) => {
  try {
    const lead = await updateSavedLeadService(
      req.user?._id,
      req.params.id,
      req.body
    );
    return res.status(200).json({ success: true, lead });
  } catch (error) {
    logger.error("[lead/saved] PATCH Error:", error.message);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Internal server error",
      ...(!error.status && { error: error.message }),
    });
  }
};

module.exports.deleteSavedLeadController = async (req, res) => {
  try {
    const result = await deleteSavedLeadService(req.user?._id, req.params.id);
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    logger.error("[lead/saved] DELETE Error:", error.message);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Internal server error",
      ...(!error.status && { error: error.message }),
    });
  }
};
