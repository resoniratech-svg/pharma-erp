const express = require("express");
const router = express.Router();
const controller = require("./retailerStock.controller");
const authMiddleware = require("../../middlewares/authMiddleware");

router.get("/", authMiddleware, controller.getRetailerStock);

module.exports = router;
