const userRoute = require("./user");
const leadRoute = require("./lead");
const listRoute = require("./list");
const router = require("express").Router();

router.use("/user", userRoute);
router.use("/lead", leadRoute);
router.use("/lists", listRoute);

module.exports = router;
