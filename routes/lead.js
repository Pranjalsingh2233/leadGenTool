const express = require("express");
const router = express.Router();
const {
    searchLeadController,
    saveLeadsController,
    getSavedLeadsController,
    updateSavedLeadController,
    deleteSavedLeadController,
    getAllCountryController,
    getAllStateController,
} = require("../controllers/lead");
const { userVerification } = require("../middlewares/verifyUser");

// ── Public routes (no auth needed) ───────────────────────────────────────────
router.get("/country", getAllCountryController);
router.get("/state", getAllStateController);

// ── Protected routes (JWT required) ──────────────────────────────────────────
router.post("/search", userVerification, searchLeadController);
router.post("/save", userVerification, saveLeadsController);
router.get("/saved", userVerification, getSavedLeadsController);
router.patch("/saved/:id", userVerification, updateSavedLeadController);
router.delete("/saved/:id", userVerification, deleteSavedLeadController);

module.exports = router;
