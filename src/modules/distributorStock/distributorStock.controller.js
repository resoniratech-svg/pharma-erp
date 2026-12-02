const prisma = require("../../config/db");
const { resolveUserScope } = require("../../utils/accessScope");

const ensureStockistForDistributor = async (scope) => {
  if (scope.stockist) return scope.stockist;
  if (!scope.distributor) return null;
  const dist = scope.distributor;
  let stockist = await prisma.stockist.findFirst({ where: { code: dist.code } });
  if (!stockist) {
    stockist = await prisma.stockist.create({
      data: {
        name: dist.name,
        code: dist.code,
        mobile: dist.mobile || "0000000000",
        email: dist.email || null,
        address: dist.address || null,
        drugLicenseNumber: dist.drugLicenseNumber || null,
        isActive: dist.status !== "Inactive",
      },
    });
  }
  return stockist;
};

const getDistributorStock = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    let where = {};

    if (scope.isAdmin || scope.isOperationalStaff) {
      if (req.query.stockistId) {
        where.stockistId = Number(req.query.stockistId);
      } else if (req.query.distributorCode) {
        const s = await prisma.stockist.findFirst({
          where: { code: String(req.query.distributorCode) },
        });
        if (!s) {
          return res.status(200).json({ success: true, data: [] });
        }
        where.stockistId = s.id;
      }
    } else if (scope.isDistributor) {
      const ownStockist = await ensureStockistForDistributor(scope);
      if (!ownStockist) {
        return res.status(200).json({ success: true, data: [] });
      }
      where = { stockistId: ownStockist.id };
    } else if (scope.isRetailer) {
      if (!scope.retailer?.stockistId) {
        return res.status(200).json({ success: true, data: [] });
      }
      where = {
        stockistId: scope.retailer.stockistId,
        isAvailableForRetailer: true,
        quantity: { gt: 0 },
      };
    } else {
      return res.status(200).json({ success: true, data: [] });
    }

    const rows = await prisma.distributorStock.findMany({
      where,
      include: {
        stockist: true,
        product: {
          include: {
            category: true,
          },
        },
      },
      orderBy: { id: "desc" },
    });

    res.status(200).json({ success: true, data: rows });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

const toggleRetailAvailability = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const id = Number(req.params.id);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: "Invalid stock record ID" });
    }

    const existing = await prisma.distributorStock.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: "Stock record not found" });
    }

    if (!(scope.isAdmin || scope.isOperationalStaff)) {
      if (!scope.isDistributor) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
      const ownStockist = await ensureStockistForDistributor(scope);
      if (!ownStockist || ownStockist.id !== existing.stockistId) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
    }

    const nextValue =
      req.body.isAvailableForRetailer !== undefined
        ? Boolean(req.body.isAvailableForRetailer)
        : !existing.isAvailableForRetailer;

    const updated = await prisma.distributorStock.update({
      where: { id },
      data: { isAvailableForRetailer: nextValue },
      include: {
        stockist: true,
        product: {
          include: {
            category: true,
          },
        },
      },
    });

    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

module.exports = {
  getDistributorStock,
  toggleRetailAvailability,
};
