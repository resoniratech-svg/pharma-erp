const service =
require("./dispatch.service");
const { resolveUserScope, canAccessDispatch, getDistributorAccessibleOrderKeys } = require("../../utils/accessScope");

const createDispatch =
async (req, res) => {

  try {
    const scope = await resolveUserScope(req);
    if (scope.isRetailer || scope.isMR) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const result =
      await service
      .createDispatchService(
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

const getDispatches =
async (req, res) => {

  try {
    const scope = await resolveUserScope(req);
    if (!scope.isAdmin && !scope.isOperationalStaff && !scope.isDistributor) {
      return res.status(200).json({ success: true, data: [] });
    }

    const result =
      await service
      .getDispatchesService();

    let filtered = result;
    if (scope.isDistributor) {
      const accessibleOrderKeys = await getDistributorAccessibleOrderKeys(scope);
      filtered = (result || []).filter((d) => canAccessDispatch(scope, d, accessibleOrderKeys));
    }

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

const getDispatchById =
async (req, res) => {

  try {
    const scope = await resolveUserScope(req);
    const result =
      await service
      .getDispatchByIdService(
        Number(req.params.id)
      );

    if (!result) {
      return res.status(404).json({ success: false, message: "Dispatch not found" });
    }
    const accessibleKeysById = scope.isDistributor ? await getDistributorAccessibleOrderKeys(scope) : null;
    if (!canAccessDispatch(scope, result, accessibleKeysById)) {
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

const updateDispatch =
async (req, res) => {

  try {
    const scope = await resolveUserScope(req);
    const existing = await service.getDispatchByIdService(Number(req.params.id));
    if (!existing) {
      return res.status(404).json({ success: false, message: "Dispatch not found" });
    }
    const accessibleKeysUpd = scope.isDistributor ? await getDistributorAccessibleOrderKeys(scope) : null;
    if (!canAccessDispatch(scope, existing, accessibleKeysUpd)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const result =
      await service
      .updateDispatchService(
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

module.exports = {
  createDispatch,
  getDispatches,
  getDispatchById,
  updateDispatch,
};