const express = require("express");
const router = express.Router();

const controller = require("./distributor.controller");
const authMiddleware = require("../../middlewares/authMiddleware");

router.get("/", authMiddleware, controller.getDistributors);
router.post("/", authMiddleware, controller.createDistributor);
router.put("/:id", authMiddleware, controller.updateDistributor);

module.exports = router;
