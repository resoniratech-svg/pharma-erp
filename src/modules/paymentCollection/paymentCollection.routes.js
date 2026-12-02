const express = require("express");
const router = express.Router();
const controller = require("./paymentCollection.controller");
const authMiddleware = require("../../middlewares/authMiddleware");

router.get("/", authMiddleware, controller.getPaymentCollections);
router.post("/", authMiddleware, controller.createPaymentCollection);

module.exports = router;
