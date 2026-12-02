const service = require("./creditNote.service");
const { resolveUserScope, canAccessCreditNote } = require("../../utils/accessScope");

class CreditNoteController {
  async create(req, res) {
    try {
      const scope = await resolveUserScope(req);
      const body = { ...req.body };
      if (scope.isDistributor) {
        if (!scope.distributor) {
          return res.status(403).json({ success: false, message: "No distributor profile linked" });
        }
        body.distributorId = scope.distributor.id;
        body.retailerId = null;
      } else if (scope.isRetailer) {
        if (!scope.retailer) {
          return res.status(403).json({ success: false, message: "No retailer profile linked" });
        }
        body.retailerId = scope.retailer.id;
        body.distributorId = null;
      } else if (scope.isMR && scope.mr) {
        body.mrId = scope.mr.id;
      }

      const result = await service.createCreditNote(body, scope);
      res.status(201).json({
        success: true,
        data: result
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        message: error.message
      });
    }
  }

  async getAll(req, res) {
    try {
      const scope = await resolveUserScope(req);
      const { status, section } = req.query;
      const result = await service.getCreditNotes({ status, section });
      const filtered = (scope.isAdmin || scope.isOperationalStaff)
        ? result
        : (result || []).filter((cn) => canAccessCreditNote(scope, cn));
      res.status(200).json({
        success: true,
        data: filtered
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        message: error.message
      });
    }
  }

  async getById(req, res) {
    try {
      const scope = await resolveUserScope(req);
      const result = await service.getCreditNoteById(req.params.id);
      if (!canAccessCreditNote(scope, result)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
      res.status(200).json({
        success: true,
        data: result
      });
    } catch (error) {
      res.status(404).json({
        success: false,
        message: error.message
      });
    }
  }

  async settle(req, res) {
    try {
      const scope = await resolveUserScope(req);
      const existing = await service.getCreditNoteById(req.params.id);
      if (!canAccessCreditNote(scope, existing)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
      const { settlementAmount, remarks } = req.body;
      const approvedByUserId = req.user ? req.user.id : null;
      
      const result = await service.settleCreditNote(
        req.params.id,
        settlementAmount,
        remarks,
        approvedByUserId
      );

      res.status(200).json({
        success: true,
        message: "Credit Note settled successfully",
        data: result
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        message: error.message
      });
    }
  }
}

module.exports = new CreditNoteController();
