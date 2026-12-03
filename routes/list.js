const express = require("express");
const router = express.Router();
const {
  getListsController,
  createListController,
  updateListController,
  deleteListController,
  addLeadsToListController,
  removeLeadsFromListController,
} = require("../controllers/list");
const { userVerification } = require("../middlewares/verifyUser");

// All list routes require authentication
router.use(userVerification);

router.get("/", getListsController);
router.post("/", createListController);
router.patch("/:id", updateListController);
router.delete("/:id", deleteListController);

router.post("/:id/leads", addLeadsToListController);
router.delete("/:id/leads", removeLeadsFromListController);

module.exports = router;
