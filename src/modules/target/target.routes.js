const express = require("express");

const router = express.Router();

const controller = require("./target.controller");
const authMiddleware = require("../../middlewares/authMiddleware");

router.post("/", authMiddleware, controller.createTarget);

router.get("/", authMiddleware, controller.getAllTargets);

router.get(
  "/mr/:mrId",
  authMiddleware,
  controller.getTargetsByMr
);

router.get(
  "/month/:month/:year",
  authMiddleware,
  controller.getTargetsByMonth
);

router.get("/:id", authMiddleware, controller.getTargetById);

router.put("/:id", authMiddleware, controller.updateTarget);

router.delete(
  "/:id",
  authMiddleware,
  controller.deleteTarget
);

module.exports = router;