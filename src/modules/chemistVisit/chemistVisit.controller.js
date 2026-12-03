const service = require("./chemistVisit.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createChemistVisit = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const data = await service.createChemistVisit(req.body, scope);
    res.status(201).json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const bulkImportChemistVisits = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : Array.isArray(req.body) ? req.body : [];
    const inserted = await service.bulkCreateChemistVisits(rows, scope);
    res.status(201).json({
      success: true,
      insertedCount: inserted.length,
      data: inserted,
    });
  } catch (error) {
    console.error("Chemist/Stockist Visit Bulk Import Error:", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

const getAllChemistVisits = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer) {
      return res.json({ success: true, data: [] });
    }
    const partyType = req.query.partyType ? String(req.query.partyType).toUpperCase() : null;
    const data = await service.getAllChemistVisits(partyType);
    const filtered = scope.isHierarchyRole
      ? (data || []).filter((v) => scope.allowedMrIds.includes(v.mrId))
      : data;

    res.json({ success: true, data: filtered });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const getChemistVisitById = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const data = await service.getChemistVisitById(req.params.id);
    if (!scope.isAdmin && !scope.isOperationalStaff) {
      if (!data || !scope.isHierarchyRole || !scope.allowedMrIds.includes(data.mrId)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
    }
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const updateChemistVisit = async (req, res) => {
  try {
    const data = await service.updateChemistVisit(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const deleteChemistVisit = async (req, res) => {
  try {
    const data = await service.deleteChemistVisit(req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const getChemistVisitsByMr = async (req, res) => {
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

    const partyType = req.query.partyType ? String(req.query.partyType).toUpperCase() : null;
    const data = await service.getChemistVisitsByMr(mrId, partyType);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const getChemistVisitsByChemist = async (req, res) => {
  try {
    const data = await service.getChemistVisitsByChemist(req.params.chemistId);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

module.exports = {
  createChemistVisit,
  bulkImportChemistVisits,
  getAllChemistVisits,
  getChemistVisitById,
  updateChemistVisit,
  deleteChemistVisit,
  getChemistVisitsByMr,
  getChemistVisitsByChemist,
};
