const prisma = require("../../config/db");
const service = require("./dailyReport.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createDailyReport = async (req, res) => {
  try {
    let mrId = Number(req.body.mrId);
    if (req.user && req.user.id) {
      const mr = await prisma.mR.findUnique({
        where: { userId: req.user.id },
      });
      if (mr) {
        mrId = mr.id;
      } else if (req.user.role === 'SUPER_ADMIN' || req.user.role === 'ADMIN') {
        const firstMR = await prisma.mR.findFirst();
        if (firstMR) {
          mrId = firstMR.id;
        }
      }
    }

    const data = await service.createDailyReportService({
      ...req.body,
      mrId,
    });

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

const getAllDailyReports = async (req, res) => {
  const scope = await resolveUserScope(req);
  if (scope.isDistributor || scope.isRetailer) {
    return res.json({ success: true, data: [] });
  }
  const data = await service.getAllDailyReportsService();
  const filtered = scope.isHierarchyRole
    ? (data || []).filter((r) => scope.allowedMrIds.includes(r.mrId))
    : data;

  res.json({
    success: true,
    data: filtered,
  });
};

const getDailyReportById = async (req, res) => {
  const scope = await resolveUserScope(req);
  const data = await service.getDailyReportByIdService(req.params.id);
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

const updateDailyReport = async (req, res) => {
  const scope = await resolveUserScope(req);
  const existing = await service.getDailyReportByIdService(req.params.id);
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!existing || !scope.isHierarchyRole || !scope.allowedMrIds.includes(existing.mrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }
  const data = await service.updateDailyReportService(
    req.params.id,
    req.body
  );

  res.json({
    success: true,
    data,
  });
};

const deleteDailyReport = async (req, res) => {
  const scope = await resolveUserScope(req);
  const existing = await service.getDailyReportByIdService(req.params.id);
  if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!existing || !scope.isHierarchyRole || !scope.allowedMrIds.includes(existing.mrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }
  await service.deleteDailyReportService(req.params.id);

  res.json({
    success: true,
    message: "Daily Report deleted successfully",
  });
};

const getDailyReportsByMr = async (req, res) => {
  const scope = await resolveUserScope(req);
  let mrId = Number(req.params.mrId);
  if (scope.isAdmin && mrId === 1) {
    mrId = 2;
  } else if (!scope.isAdmin && !scope.isOperationalStaff) {
    if (!scope.isHierarchyRole || !scope.allowedMrIds.includes(mrId)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
  }

  const data = await service.getDailyReportsByMrService(mrId);

  res.json({
    success: true,
    data,
  });
};

const getDailyReportsByDate = async (req, res) => {
  const scope = await resolveUserScope(req);
  if (scope.isDistributor || scope.isRetailer) {
    return res.json({ success: true, data: [] });
  }
  const data = await service.getDailyReportsByDateService(
    req.params.date
  );
  const filtered = scope.isHierarchyRole
    ? (data || []).filter((r) => scope.allowedMrIds.includes(r.mrId))
    : data;

  res.json({
    success: true,
    data: filtered,
  });
};

const getASMDailyReports = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    let employeeId = scope.employee ? scope.employee.id : null;

    if (!employeeId && scope.isAdmin) {
      const asm = await prisma.employee.findFirst({
        where: { designation: "Area Sales Manager", status: "Active" }
      });
      if (asm) employeeId = asm.id;
    }

    if (!employeeId) {
      return res.json({ success: true, data: [] });
    }

    const data = await service.getASMDailyReportsService(employeeId);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const getRSMDailyReports = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    let employeeId = scope.employee ? scope.employee.id : null;

    if (!employeeId && scope.isAdmin) {
      const rsm = await prisma.employee.findFirst({
        where: { designation: "Regional Sales Manager", status: "Active" }
      });
      if (rsm) employeeId = rsm.id;
    }

    if (!employeeId) {
      return res.json({ success: true, data: [] });
    }

    const data = await service.getRSMDailyReportsService(employeeId);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

module.exports = {
  createDailyReport,
  getAllDailyReports,
  getDailyReportById,
  updateDailyReport,
  deleteDailyReport,
  getDailyReportsByMr,
  getDailyReportsByDate,
  getASMDailyReports,
  getRSMDailyReports,
};