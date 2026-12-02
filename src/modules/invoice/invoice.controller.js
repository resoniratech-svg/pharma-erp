const service =
  require("./invoice.service");
const { resolveUserScope, canAccessInvoice } = require("../../utils/accessScope");

const createInvoice =
  async (req, res) => {

    try {
      const scope = await resolveUserScope(req);
      if (scope.isRetailer || scope.isMR) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }

      const result =
        await service
          .createInvoiceService(
            req.body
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

const getInvoices =
  async (req, res) => {

    try {
      const scope = await resolveUserScope(req);
      if (!scope.isAdmin && !scope.isOperationalStaff && !scope.isDistributor && !scope.isRetailer) {
        return res.status(200).json({ success: true, data: [] });
      }

      const result =
        await service
          .getInvoicesService();

      const filtered = (scope.isDistributor || scope.isRetailer)
        ? (result || []).filter((inv) => canAccessInvoice(scope, inv))
        : result;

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

const getInvoiceById =
  async (req, res) => {

    try {
      const scope = await resolveUserScope(req);
      const result =
        await service
          .getInvoiceByIdService(
            Number(req.params.id)
          );

      if (!result) {
        return res.status(404).json({ success: false, message: "Invoice not found" });
      }
      if (!canAccessInvoice(scope, result)) {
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

const updateInvoice =
  async (req, res) => {

    try {
      const scope = await resolveUserScope(req);
      const existing = await service.getInvoiceByIdService(Number(req.params.id));
      if (!existing) {
        return res.status(404).json({ success: false, message: "Invoice not found" });
      }
      if (!canAccessInvoice(scope, existing) || scope.isRetailer) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }

      const result =
        await service
          .updateInvoiceService(
            Number(req.params.id),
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

const deleteInvoice =
  async (req, res) => {

    try {
      const scope = await resolveUserScope(req);
      if (!scope.isAdmin && !scope.isOperationalStaff) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }

      await service
        .deleteInvoiceService(
          Number(req.params.id)
        );

      res.status(200).json({
        success: true,
        message:
          "Invoice deleted successfully",
      });

    } catch (error) {

      res.status(400).json({
        success: false,
        message: error.message,
      });

    }
  };

module.exports = {
  createInvoice,
  getInvoices,
  getInvoiceById,
  updateInvoice,
  deleteInvoice,
};