const service =
  require("./retailer.service");
const { resolveUserScope } = require("../../utils/accessScope");

const createRetailer =
  async (req, res) => {
    try {
      const scope = await resolveUserScope(req);
      if (scope.isRetailer || scope.isMR) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
      const payload = { ...req.body };
      if (scope.isDistributor && scope.stockist) {
        payload.stockistId = scope.stockist.id;
      }

      const result =
        await service
          .createRetailerService(
            payload
          );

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

const getRetailers =
  async (req, res) => {
    try {
      const scope = await resolveUserScope(req);
      if (scope.isRetailer) {
        return res.status(200).json({
          success: true,
          data: scope.retailer ? [scope.retailer] : [],
        });
      }
      if (scope.isDistributor) {
        const result = scope.stockist
          ? await service.getRetailersByStockistService(scope.stockist.id)
          : [];
        return res.status(200).json({ success: true, data: result });
      }

      const result =
        await service
          .getRetailersService();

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

const getRetailerById =
  async (req, res) => {
    try {
      const scope = await resolveUserScope(req);
      const id = Number(req.params.id);
      const result =
        await service
          .getRetailerByIdService(
            id
          );
      if (scope.isRetailer && (!scope.retailer || scope.retailer.id !== id)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
      if (scope.isDistributor && (!result || !scope.stockist || result.stockistId !== scope.stockist.id)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }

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

const updateRetailer =
  async (req, res) => {
    try {
      const scope = await resolveUserScope(req);
      const id = Number(req.params.id);
      if (scope.isMR) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
      if (scope.isRetailer && (!scope.retailer || scope.retailer.id !== id)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
      if (scope.isDistributor) {
        const existing = await service.getRetailerByIdService(id);
        if (!existing || !scope.stockist || existing.stockistId !== scope.stockist.id) {
          return res.status(403).json({ success: false, message: "Access denied" });
        }
      }

      const result =
        await service
          .updateRetailerService(
            id,
            req.body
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

const deleteRetailer =
  async (req, res) => {
    try {

      await service
        .deleteRetailerService(
          Number(req.params.id)
        );

      res.status(200).json({
        success: true,
        message:
          "Retailer deleted successfully",
      });

    } catch (error) {

      res.status(400).json({
        success: false,
        message: error.message,
      });

    }
  };

const getRetailersByStockist =
  async (req, res) => {
    try {

      const result =
        await service
          .getRetailersByStockistService(
            Number(
              req.params.stockistId
            )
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
  createRetailer,
  getRetailers,
  getRetailerById,
  updateRetailer,
  deleteRetailer,
  getRetailersByStockist,
};