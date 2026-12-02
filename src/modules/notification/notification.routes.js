const express = require("express");

const router = express.Router();

const controller = require("./notification.controller");
const authMiddleware = require("../../middlewares/authMiddleware");

router.post(
  "/",
  authMiddleware,
  controller.createNotification
);

router.get(
  "/",
  authMiddleware,
  controller.getAllNotifications
);

router.get(
  "/mr/:mrId",
  authMiddleware,
  controller.getNotificationsByMr
);

router.get(
  "/:id",
  authMiddleware,
  controller.getNotificationById
);

router.patch(
  "/:id/read",
  authMiddleware,
  controller.markAsRead
);

router.delete(
  "/:id",
  authMiddleware,
  controller.deleteNotification
);

module.exports = router;