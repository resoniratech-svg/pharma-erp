const prisma = require("../config/db");
const { canonicalizeModuleName } = require("../utils/moduleCatalog");

const checkFeature = (featureName) => {
  return async (req, res, next) => {
    try {
      if (req.user?.role === "SUPER_ADMIN") {
        return next();
      }

      const companyId = req.user.companyId;

      if (!companyId) {
        return next();
      }

      const parentModuleName = canonicalizeModuleName(featureName);
      const featureNamesToCheck = Array.from(
        new Set([featureName, parentModuleName].filter(Boolean))
      );

      const permission =
        await prisma.companyFeaturePermission.findFirst({
          where: {
            companyId,
            enabled: true,
            feature: {
              name: { in: featureNamesToCheck },
            },
          },
        });

      if (!permission) {
        return res.status(403).json({
          success: false,
          message:
            `Feature '${featureName}' is not enabled for your company`,
        });
      }

      next();

    } catch (error) {

      return res.status(500).json({
        success: false,
        message: error.message,
      });

    }
  };
};

module.exports = checkFeature;