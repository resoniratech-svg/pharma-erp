const service = require("./employee.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createEmployee = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer || scope.isMR) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const data = { ...req.body, creatorUserId: req.user ? req.user.id : null, creatorUserRole: req.user ? req.user.role : null };
    const result = await service.createEmployeeService(data);
    res.status(201).json({
      success: true,
      data: result,
      message: "Employee created successfully",
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const getEmployees = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const result = await service.getEmployeesService(req.query);
    let filtered = result;
    if (scope.isDistributor || scope.isRetailer) {
      filtered = [];
    } else if (scope.isHierarchyRole) {
      const allowedSet = new Set(scope.allowedEmployeeIds);
      filtered = (result || []).filter((e) => allowedSet.has(e.id));
    }
    res.status(200).json({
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

const getEmployeeById = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const id = Number(req.params.id);
    if (scope.isDistributor || scope.isRetailer || (scope.isHierarchyRole && !scope.allowedEmployeeIds.includes(id))) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const result = await service.getEmployeeByIdService(id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    res.status(404).json({
      success: false,
      message: error.message,
    });
  }
};

const getSalesOrganizationTree = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer) {
      return res.status(200).json({ success: true, data: [] });
    }
    const rootEmpId = scope.isHierarchyRole ? (scope.employee ? scope.employee.id : -1) : null;
    const result = await service.getSalesOrganizationTreeService(rootEmpId);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const getMyTeam = async (req, res) => {
  try {
    const userId = req.user ? req.user.id : null;
    const userRole = req.user ? req.user.role : null;
    const result = await service.getMyTeamService(userId, userRole);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const updateEmployee = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const id = Number(req.params.id);
    if (
      scope.isDistributor ||
      scope.isRetailer ||
      scope.isMR ||
      (scope.isHierarchyRole && !scope.allowedEmployeeIds.includes(id))
    ) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const result = await service.updateEmployeeService(id, req.body);
    res.status(200).json({
      success: true,
      data: result,
      message: "Employee updated successfully",
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const deleteEmployee = async (req, res) => {
  try {
    await service.deleteEmployeeService(Number(req.params.id));
    res.status(200).json({
      success: true,
      message: "Employee deleted successfully",
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

module.exports = {
  createEmployee,
  getEmployees,
  getEmployeeById,
  getSalesOrganizationTree,
  getMyTeam,
  updateEmployee,
  deleteEmployee,
};
