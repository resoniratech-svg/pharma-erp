const service = require("./target.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createTarget = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (!scope.isAdmin && !scope.isHierarchyRole) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    if (scope.isHierarchyRole && req.body.mrId && !scope.allowedMrIds.includes(Number(req.body.mrId))) {
      return res.status(403).json({ success: false, message: "Cannot create target outside your hierarchy" });
    }
    const data =
      await service.createTargetService(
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

const getAllTargets = async (req, res) => {
  const scope = await resolveUserScope(req);
  if (scope.isDistributor || scope.isRetailer) {
    return res.json({ success: true, data: [] });
  }
  const data =
    await service.getAllTargetsService();
  const filtered = scope.isHierarchyRole
    ? (data || []).filter((t) => scope.allowedMrIds.includes(t.mrId))
    : data;

  res.json({
    success: true,
    data: filtered,
  });
};

const getTargetById = async (req, res) => {
  const scope = await resolveUserScope(req);
  const data =
    await service.getTargetByIdService(
      req.params.id
    );
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!data || !scope.isHierarchyRole || !scope.allowedMrIds.includes(data.mrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }

  res.json({
    success: true,
    data,
  });
};

const updateTarget = async (req, res) => {
  const scope = await resolveUserScope(req);
  const existing = await service.getTargetByIdService(req.params.id);
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!existing || !scope.isHierarchyRole || !scope.allowedMrIds.includes(existing.mrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }
  const data =
    await service.updateTargetService(
      req.params.id,
      req.body
    );

  res.json({
    success: true,
    data,
  });
};

const deleteTarget = async (req, res) => {
  const scope = await resolveUserScope(req);
  const existing = await service.getTargetByIdService(req.params.id);
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!existing || !scope.isHierarchyRole || !scope.allowedMrIds.includes(existing.mrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }
  await service.deleteTargetService(
    req.params.id
  );

  res.json({
    success: true,
    message:
      "Target deleted successfully",
  });
};

const getTargetsByMr = async (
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
    await service.getTargetsByMrService(
      req.params.mrId
    );

  res.json({
    success: true,
    data,
  });
};

const getTargetsByMonth = async (
  req,
  res
) => {
  const data =
    await service.getTargetsByMonthService(
      req.params.month,
      req.params.year
    );

  res.json({
    success: true,
    data,
  });
};

module.exports = {
  createTarget,
  getAllTargets,
  getTargetById,
  updateTarget,
  deleteTarget,
  getTargetsByMr,
  getTargetsByMonth,
};