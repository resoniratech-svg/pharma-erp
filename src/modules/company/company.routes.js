const express = require("express");

const router = express.Router();

const authMiddleware = require("../../middlewares/authMiddleware");
const roleMiddleware = require("../../middlewares/roleMiddleware");

const {
  getAll,
  create,
  remove,
  getFeatures,
  updateModules,
  updateSubscription,
} = require("./company.controller");

router.get("/", authMiddleware, roleMiddleware("SUPER_ADMIN"), getAll);
router.post("/", authMiddleware, roleMiddleware("SUPER_ADMIN"), create);
router.delete("/:id", authMiddleware, roleMiddleware("SUPER_ADMIN"), remove);
router.get("/:id/features", authMiddleware, getFeatures);
router.put("/:id/modules", authMiddleware, roleMiddleware("SUPER_ADMIN"), updateModules);
router.put("/:id/subscription", authMiddleware, roleMiddleware("SUPER_ADMIN"), updateSubscription);

module.exports = router;