const express = require("express");

const router = express.Router();

const controller = require("./lead.controller");
const authMiddleware = require("../../middlewares/authMiddleware");

router.post("/", authMiddleware, controller.createLead);

router.get("/", authMiddleware, controller.getAllLeads);

router.get("/mr/:mrId", authMiddleware, controller.getLeadsByMr);

router.get("/:id", authMiddleware, controller.getLeadById);

router.put("/:id", authMiddleware, controller.updateLead);

router.patch("/:id/assign", authMiddleware, controller.assignLead);

router.patch("/:id/convert", authMiddleware, controller.convertLead);

router.delete("/:id", authMiddleware, controller.deleteLead);

module.exports = router;