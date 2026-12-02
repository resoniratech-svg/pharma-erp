const service = require("./distributor.service");
const { resolveUserScope } = require("../../utils/accessScope");

const getDistributors = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor) {
      return res.status(200).json({
        success: true,
        data: scope.distributor ? [scope.distributor] : [],
      });
    }
    if (scope.isRetailer) {
      const data = await service.getDistributorsService();
      const filtered = scope.retailer?.stockistId
        ? data.filter((d) =>
            (scope.retailer.stockist?.code && d.code === scope.retailer.stockist.code) ||
            (scope.retailer.stockist?.name && d.name === scope.retailer.stockist.name)
          )
        : [];
      return res.status(200).json({ success: true, data: filtered });
    }
    const data = await service.getDistributorsService();
    res.status(200).json({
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

const createDistributor = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isDistributor || scope.isRetailer || scope.isMR) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const result = await service.createDistributorService(req.body);
    res.status(201).json({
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

const updateDistributor = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    if (scope.isRetailer || scope.isMR) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    if (scope.isDistributor && (!scope.distributor || Number(req.params.id) !== scope.distributor.id)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const result = await service.updateDistributorService(req.params.id, req.body);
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
  getDistributors,
  createDistributor,
  updateDistributor,
};
