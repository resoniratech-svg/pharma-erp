const {
  assignCompanyFeatures,
  getFeaturesByCompany,
  saveCompanyRolePermissions,
  getCompanyRolePermissions,
} = require("./permission.service");

const saveRolePermissions = async (req, res) => {
  try {
    const companyId =
      req.user?.role === "SUPER_ADMIN" && req.body?.companyId
        ? Number(req.body.companyId)
        : Number(req.user?.companyId || req.body?.companyId || 1);
    const { roleId, role, permissions } = req.body || {};
    const targetRole = roleId || role;

    if (!targetRole || !permissions) {
      return res.status(400).json({
        success: false,
        message: "roleId and permissions are required",
      });
    }

    const result = await saveCompanyRolePermissions(companyId, targetRole, permissions);
    res.status(200).json({
      success: true,
      message: "Role permissions saved successfully",
      data: result,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

const getRolePermissions = async (req, res) => {
  try {
    const companyId =
      req.user?.role === "SUPER_ADMIN" && req.query?.companyId
        ? Number(req.query.companyId)
        : Number(req.user?.companyId || req.query?.companyId || 1);
    const result = await getCompanyRolePermissions(companyId);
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

const assign = async (
  req,
  res
) => {
  try {

    const {
      companyId,
      featureIds,
    } = req.body;

    const result =
      await assignCompanyFeatures(
        companyId,
        featureIds
      );

    res.status(200).json({
      success: true,
      message:
        "Features assigned successfully",
      data: result,
    });

  } catch (error) {

    res.status(400).json({
      success: false,
      message: error.message,
    });

  }
};

const getCompanyPermissions =
  async (req, res) => {

    try {

      const result =
        await getFeaturesByCompany(
          Number(req.params.companyId)
        );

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
  assign,
  getCompanyPermissions,
  saveRolePermissions,
  getRolePermissions,
};