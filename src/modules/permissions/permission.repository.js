const prisma = require("../../config/db");
const {
  saveRoleModulePermissions,
  getAllRolePermissionsForCompany,
} = require("../../utils/moduleCatalog");

const assignFeatures = async (
  companyId,
  featureIds
) => {

  await prisma.companyFeaturePermission.deleteMany({
    where: {
      companyId,
    },
  });

  const data = featureIds.map(
    (featureId) => ({
      companyId,
      featureId,
      enabled: true,
    })
  );

  return prisma.companyFeaturePermission.createMany({
    data,
  });
};

const getCompanyFeatures = async (
  companyId
) => {
  return prisma.companyFeaturePermission.findMany({
    where: {
      companyId,
      enabled: true,
    },
    include: {
      feature: true,
    },
  });
};

const saveRoleMatrix = async (companyId, roleId, permissions) => {
  return saveRoleModulePermissions(prisma, companyId, roleId, permissions);
};

const getRoleMatrix = async (companyId) => {
  return getAllRolePermissionsForCompany(prisma, companyId);
};

module.exports = {
  assignFeatures,
  getCompanyFeatures,
  saveRoleMatrix,
  getRoleMatrix,
};