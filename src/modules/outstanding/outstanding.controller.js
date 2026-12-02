const service =
  require("./outstanding.service");
const prisma = require("../../config/db");
const { resolveUserScope } = require("../../utils/accessScope");

const getOutstandingByRetailer =
  async (req, res) => {

    try {
      const retailerId = Number(req.params.retailerId);
      const scope = await resolveUserScope(req);

      if (scope.isRetailer && (!scope.retailer || scope.retailer.id !== retailerId)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
      if (scope.isDistributor) {
        const ret = await prisma.retailer.findUnique({ where: { id: retailerId } });
        if (!ret || !scope.stockist || ret.stockistId !== scope.stockist.id) {
          return res.status(403).json({ success: false, message: "Access denied" });
        }
      }

      const result =
        await service.getOutstandingByRetailerService(
          retailerId
        );

      res.status(200).json({
        success: true,
        data: result,
      });

    } catch (error) {

      res.status(400).json({
        success: false,
        message:
          error.message,
      });

    }

  };

module.exports = {
  getOutstandingByRetailer,
};