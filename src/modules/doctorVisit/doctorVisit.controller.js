const service = require("./doctorVisit.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createDoctorVisit = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const result = await service.createDoctorVisitService(req.body, scope);
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    console.error("Doctor Visit Error:", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

const bulkImportDoctorVisits = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : Array.isArray(req.body) ? req.body : [];
    const inserted = await service.bulkCreateDoctorVisitsService(rows, scope);
    res.status(201).json({
      success: true,
      insertedCount: inserted.length,
      data: inserted,
    });
  } catch (error) {
    console.error("Doctor Visit Bulk Import Error:", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

const getDoctorVisits = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer) {
      return res.status(200).json({ success: true, data: [] });
    }

    const result = await service.getDoctorVisitsService();
    const filtered = scope.isHierarchyRole
      ? (result || []).filter((v) => scope.allowedMrIds.includes(v.mrId))
      : result;

    res.status(200).json({ success: true, data: filtered });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const getDoctorVisitById = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const result = await service.getDoctorVisitByIdService(Number(req.params.id));
    if (!scope.isAdmin && !scope.isOperationalStaff) {
      if (!result || !scope.isHierarchyRole || !scope.allowedMrIds.includes(result.mrId)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
    }
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const updateDoctorVisit = async (req, res) => {
  try {
    const result = await service.updateDoctorVisitService(Number(req.params.id), req.body);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const deleteDoctorVisit = async (req, res) => {
  try {
    await service.deleteDoctorVisitService(Number(req.params.id));
    res.status(200).json({ success: true, message: "Doctor Visit deleted successfully" });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const getDoctorVisitsByMR = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    let mrId = Number(req.params.mrId);
    if (scope.isAdmin && mrId === 1) {
      mrId = 2;
    } else if (!scope.isAdmin && !scope.isOperationalStaff) {
      if (!scope.isHierarchyRole || !scope.allowedMrIds.includes(mrId)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
    }

    const result = await service.getDoctorVisitsByMRService(mrId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const getDoctorVisitsByDoctor = async (req, res) => {
  try {
    const result = await service.getDoctorVisitsByDoctorService(Number(req.params.doctorId));
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    console.error("Doctor Visit Error:", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

module.exports = {
  createDoctorVisit,
  bulkImportDoctorVisits,
  getDoctorVisits,
  getDoctorVisitById,
  updateDoctorVisit,
  deleteDoctorVisit,
  getDoctorVisitsByMR,
  getDoctorVisitsByDoctor,
};
