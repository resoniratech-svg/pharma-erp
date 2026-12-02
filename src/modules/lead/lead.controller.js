const service = require("./lead.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createLead = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const body = { ...req.body };
    if (scope.isMR && scope.mr) {
      body.assignedMrId = scope.mr.id;
    }
    const data = await service.createLeadService(body);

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

const getAllLeads = async (req, res) => {
  const scope = await resolveUserScope(req);
  if (scope.isDistributor || scope.isRetailer) {
    return res.json({ success: true, data: [] });
  }
  const data = await service.getAllLeadsService();
  const filtered = scope.isHierarchyRole
    ? (data || []).filter((l) => l.assignedMrId && scope.allowedMrIds.includes(l.assignedMrId))
    : data;

  res.json({
    success: true,
    data: filtered,
  });
};

const getLeadById = async (req, res) => {
  const scope = await resolveUserScope(req);
  const data = await service.getLeadByIdService(req.params.id);
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!data || !scope.isHierarchyRole || !scope.allowedMrIds.includes(data.assignedMrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }

  res.json({
    success: true,
    data,
  });
};

const updateLead = async (req, res) => {
  const scope = await resolveUserScope(req);
  const existing = await service.getLeadByIdService(req.params.id);
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!existing || !scope.isHierarchyRole || !scope.allowedMrIds.includes(existing.assignedMrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }
  const data = await service.updateLeadService(
    req.params.id,
    req.body
  );

  res.json({
    success: true,
    data,
  });
};

const deleteLead = async (req, res) => {
  const scope = await resolveUserScope(req);
  const existing = await service.getLeadByIdService(req.params.id);
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!existing || !scope.isHierarchyRole || !scope.allowedMrIds.includes(existing.assignedMrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }
  await service.deleteLeadService(req.params.id);

  res.json({
    success: true,
    message: "Lead deleted successfully",
  });
};

const getLeadsByMr = async (req, res) => {
  const scope = await resolveUserScope(req);
  const mrId = Number(req.params.mrId);
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!scope.isHierarchyRole || !scope.allowedMrIds.includes(mrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }
  const data = await service.getLeadsByMrService(
    req.params.mrId
  );

  res.json({
    success: true,
    data,
  });
};

const assignLead = async (req, res) => {
  const data = await service.assignLeadService(
    req.params.id,
    req.body.mrId
  );

  res.json({
    success: true,
    data,
  });
};

const convertLead = async (req, res) => {
  const { convertedTo, stockistId } = req.body;
  const data = await service.convertLeadService(
    req.params.id,
    convertedTo,
    stockistId
  );

  res.json({
    success: true,
    data,
  });
};

module.exports = {
  createLead,
  getAllLeads,
  getLeadById,
  updateLead,
  deleteLead,
  getLeadsByMr,
  assignLead,
  convertLead,
};