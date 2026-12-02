const service = require("./dashboard.service");

const getNSMDashboard = async (req, res) => {
  try {
    const fy = req.query.financialYear || "2026-27";
    const result = await service.getNSMDashboardKPIs(fy, req.user);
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

const getRSMDashboard = async (req, res) => {
  try {
    const userId = req.user ? req.user.id : null;
    const userRole = req.user ? req.user.role : null;
    const employeeId = req.query.employeeId || null;
    const fy = req.query.financialYear || "2026-27";
    const result = await service.getRSMDashboardKPIs(userId, employeeId, fy, userRole);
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

const getASMDashboard = async (req, res) => {
  try {
    const userId = req.user ? req.user.id : null;
    const userRole = req.user ? req.user.role : null;
    const employeeId = req.query.employeeId || null;
    const fy = req.query.financialYear || "2026-27";
    const result = await service.getASMDashboardKPIs(userId, employeeId, fy, userRole);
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

const getMRDashboard = async (req, res) => {
  try {
    const userId = req.user ? req.user.id : null;
    const userRole = req.user ? req.user.role : null;
    const employeeId = req.query.employeeId || null;
    const fy = req.query.financialYear || "2026-27";
    const result = await service.getMRDashboardKPIs(userId, employeeId, fy, userRole);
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

const getStatePerformance = async (req, res) => {
  try {
    const fy = req.query.financialYear || "2026-27";
    const result = await service.getStatePerformanceData(fy);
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

const getTeamPerformance = async (req, res) => {
  try {
    const fy = req.query.financialYear || "2026-27";
    const result = await service.getTeamPerformanceData(fy);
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

const getSalesOperations = async (req, res) => {
  try {
    const fy = req.query.financialYear || "2026-27";
    const result = await service.getSalesOperationsData(fy);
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

module.exports = {
  getNSMDashboard,
  getRSMDashboard,
  getASMDashboard,
  getMRDashboard,
  getStatePerformance,
  getTeamPerformance,
  getSalesOperations,
};
