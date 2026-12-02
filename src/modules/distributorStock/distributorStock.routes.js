const express = require("express");
const router = express.Router();
const controller = require("./distributorStock.controller");
const authMiddleware = require("../../middlewares/authMiddleware");

router.get("/", authMiddleware, controller.getDistributorStock);
router.patch("/:id/availability", authMiddleware, controller.toggleRetailAvailability);

module.exports = router;
