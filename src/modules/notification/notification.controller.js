const service = require("./notification.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createNotification = async (
  req,
  res
) => {
  try {
    const data =
      await service.createNotificationService(
        req.body
      );

    res.status(201).json({
      success: true,
      data,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const getAllNotifications = async (
  req,
  res
) => {
  const scope = await resolveUserScope(req);
  const data =
    await service.getAllNotificationsService();
  let filtered = data;
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (scope.isHierarchyRole) {
      filtered = (data || []).filter((n) => !n.mrId || scope.allowedMrIds.includes(n.mrId));
    } else {
      filtered = (data || []).filter((n) => !n.mrId);
    }
  }

  res.json({
    success: true,
    data: filtered,
  });
};

const getNotificationById = async (
  req,
  res
) => {
  const scope = await resolveUserScope(req);
  const data =
    await service.getNotificationByIdService(
      req.params.id
    );
  if (!scope.isAdmin && !scope.isOperationalStaff && data?.mrId) {
    if (!scope.isHierarchyRole || !scope.allowedMrIds.includes(data.mrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }

  res.json({
    success: true,
    data,
  });
};

const getNotificationsByMr = async (
  req,
  res
) => {
  const scope = await resolveUserScope(req);
  const mrId = Number(req.params.mrId);
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!scope.isHierarchyRole || !scope.allowedMrIds.includes(mrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }
  const data =
    await service.getNotificationsByMrService(
      req.params.mrId
    );

  res.json({
    success: true,
    data,
  });
};

const markAsRead = async (
  req,
  res
) => {
  const data =
    await service.markAsReadService(
      req.params.id
    );

  res.json({
    success: true,
    data,
  });
};

const deleteNotification = async (
  req,
  res
) => {
  await service.deleteNotificationService(
    req.params.id
  );

  res.json({
    success: true,
    message:
      "Notification deleted successfully",
  });
};

module.exports = {
  createNotification,
  getAllNotifications,
  getNotificationById,
  getNotificationsByMr,
  markAsRead,
  deleteNotification,
};