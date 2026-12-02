const prisma = require("../../config/db");
const service = require("./tourPlan.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createTourPlan = async (req, res) => {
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

    const data = await service.createTourPlanService({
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

const getAllTourPlans = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer) {
      return res.json({ success: true, data: [] });
    }
    const data = await service.getAllTourPlansService();
    const filtered = scope.isHierarchyRole
      ? (data || []).filter((tp) => scope.allowedMrIds.includes(tp.mrId))
      : data;

    res.json({
      success: true,
      data: filtered,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const getTourPlanById = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const data = await service.getTourPlanByIdService(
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
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const updateTourPlan = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const existing = await service.getTourPlanByIdService(req.params.id);
    if (!scope.isAdmin && !scope.isOperationalStaff) {
      if (!existing || !scope.isHierarchyRole || !scope.allowedMrIds.includes(existing.mrId)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
    }
    const data = await service.updateTourPlanService(
      req.params.id,
      req.body
    );

    res.json({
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

const deleteTourPlan = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const existing = await service.getTourPlanByIdService(req.params.id);
    if (!scope.isAdmin && !scope.isOperationalStaff) {
      if (!existing || !scope.isHierarchyRole || !scope.allowedMrIds.includes(existing.mrId)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
    }
    await service.deleteTourPlanService(
      req.params.id
    );

    res.json({
      success: true,
      message: "Tour Plan deleted successfully",
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const getTourPlansByMr = async (req, res) => {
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

    const data = await service.getTourPlansByMrService(mrId);

    res.json({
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

const getTourPlansByDate = async (
  req,
  res
) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer) {
      return res.json({ success: true, data: [] });
    }
    const data =
      await service.getTourPlansByDateService(
        req.params.date
      );
    const filtered = scope.isHierarchyRole
      ? (data || []).filter((tp) => scope.allowedMrIds.includes(tp.mrId))
      : data;

    res.json({
      success: true,
      data: filtered,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const approveTourPlan = async (req, res) => {
  try {
    const data =
      await service.approveTourPlanService(
        req.params.id
      );

    res.json({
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

const completeTourPlan = async (
  req,
  res
) => {
  try {
    const data =
      await service.completeTourPlanService(
        req.params.id
      );

    res.json({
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

const getTodaySchedule = async (
  req,
  res
) => {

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

    const data =
      await service.getTodayScheduleService(
        mrId
      );

    if (!data) {

      return res.status(404).json({
        success: false,
        message: "No Tour Plan Found"
      });

    }

    return res.status(200).json({
      success: true,
      data
    });

  } catch (error) {

    return res.status(500).json({
      success: false,
      message: error.message
    });

  }

};

const getASMTourPlans = async (req, res) => {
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

    const data = await service.getASMTourPlansService(employeeId);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const rejectTourPlan = async (req, res) => {
  try {
    const { remarks } = req.body;
    const data = await service.rejectTourPlanService(req.params.id, remarks);

    res.json({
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

module.exports = {
  createTourPlan,
  getAllTourPlans,
  getTourPlanById,
  updateTourPlan,
  deleteTourPlan,
  getTourPlansByMr,
  getTourPlansByDate,
  approveTourPlan,
  rejectTourPlan,
  completeTourPlan,
  getTodaySchedule,
  getASMTourPlans,
};