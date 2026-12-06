const {
  assignFeatures,
  getCompanyFeatures,
  saveRoleMatrix,
  getRoleMatrix,
} = require("./permission.repository");

const assignCompanyFeatures = async (
  companyId,
  featureIds
) => {
  return assignFeatures(
    companyId,
    featureIds
  );
};

const getFeaturesByCompany = async (
  companyId
) => {
  return getCompanyFeatures(
    companyId
  );
};

const saveCompanyRolePermissions = async (companyId, roleId, permissions) => {
  return saveRoleMatrix(companyId, roleId, permissions);
};

const getCompanyRolePermissions = async (companyId) => {
  return getRoleMatrix(companyId);
};

module.exports = {
  assignCompanyFeatures,
  getFeaturesByCompany,
  saveCompanyRolePermissions,
  getCompanyRolePermissions,
};