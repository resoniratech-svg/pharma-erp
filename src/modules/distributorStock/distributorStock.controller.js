const prisma = require("../../config/db");
const { resolveUserScope } = require("../../utils/accessScope");

const APPROVED_DISTRIBUTOR_ORDER_STATUSES = [
  "APPROVED",
  "PARTIALLY_PAID",
  "PROCESSING",
  "PARTIALLY_FULFILLED",
  "DISPATCHED",
  "INVOICE GENERATED",
  "INVOICED",
  "DELIVERED",
  "FULFILLED",
  "COMPLETED",
  "Approved",
  "Partially Paid",
  "Processing",
  "Partially Fulfilled",
  "Dispatched",
  "Invoice Generated",
  "Delivered",
  "Fulfilled",
];

const ensureStockistForDistributor = async (scope) => {
  if (scope.stockist) return scope.stockist;
  if (!scope.distributor) return null;
  const dist = scope.distributor;
  let stockist = null;
  if (dist.code) {
    stockist = await prisma.stockist.findFirst({ where: { code: dist.code } });
  }
  if (!stockist) {
    stockist = await prisma.stockist.create({
      data: {
        name: dist.name,
        code: dist.code || null,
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

/**
 * Idempotently syncs any pre-existing approved distributor purchase orders
 * (stockistId set, retailerId/chemistId/hospitalId null, stockTransferred=false)
 * into DistributorStock for that specific distributor without double-counting
 * orders that already have an OUTWARD_DISTRIBUTOR_ORDER movement.
 */
const syncApprovedOrdersToDistributorStock = async (stockistId) => {
  if (!stockistId) return;

  const pendingSyncOrders = await prisma.retailerOrder.findMany({
    where: {
      stockistId: Number(stockistId),
      retailerId: null,
      chemistId: null,
      hospitalId: null,
      stockTransferred: false,
      status: { in: APPROVED_DISTRIBUTOR_ORDER_STATUSES },
    },
    select: { id: true },
  });

  if (pendingSyncOrders.length === 0) return;

  await prisma.$transaction(async (tx) => {
    const ordersToSync = await tx.retailerOrder.findMany({
      where: {
        stockistId: Number(stockistId),
        retailerId: null,
        chemistId: null,
        hospitalId: null,
        stockTransferred: false,
        status: { in: APPROVED_DISTRIBUTOR_ORDER_STATUSES },
      },
      include: {
        orderItems: {
          include: { product: true },
        },
      },
      orderBy: { id: "asc" },
    });

    for (const order of ordersToSync) {
      const existingMovement = order.orderNumber
        ? await tx.stockMovement.findFirst({
            where: {
              movementType: "OUTWARD_DISTRIBUTOR_ORDER",
              remarks: { contains: order.orderNumber },
            },
            select: { id: true },
          })
        : null;

      if (!existingMovement) {
        for (const item of order.orderItems || []) {
          const qty = Number(item.quantity || 0);
          if (qty <= 0 || !item.productId) continue;

          await tx.distributorStock.upsert({
            where: {
              stockistId_productId: {
                stockistId: Number(stockistId),
                productId: item.productId,
              },
            },
            create: {
              companyId: order.companyId || 1,
              stockistId: Number(stockistId),
              productId: item.productId,
              quantity: qty,
              reorderLevel: item.product?.reorderLevel ?? 50,
              isAvailableForRetailer: true,
            },
            update: {
              quantity: { increment: qty },
            },
          });
        }
      }

      await tx.retailerOrder.update({
        where: { id: order.id },
        data: { stockTransferred: true },
      });
    }
  });
};

const getDistributorStock = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    let where = {};

    if (scope.isAdmin || scope.isOperationalStaff) {
      if (req.query.stockistId) {
        const targetId = Number(req.query.stockistId);
        await syncApprovedOrdersToDistributorStock(targetId);
        where.stockistId = targetId;
      } else if (req.query.distributorCode) {
        const s = await prisma.stockist.findFirst({
          where: { code: String(req.query.distributorCode) },
        });
        if (!s) {
          return res.status(200).json({ success: true, data: [] });
        }
        await syncApprovedOrdersToDistributorStock(s.id);
        where.stockistId = s.id;
      } else {
        const untransferred = await prisma.retailerOrder.findMany({
          where: {
            stockTransferred: false,
            stockistId: { not: null },
            retailerId: null,
            chemistId: null,
            hospitalId: null,
            status: { in: APPROVED_DISTRIBUTOR_ORDER_STATUSES },
          },
          select: { stockistId: true },
          distinct: ["stockistId"],
        });
        for (const row of untransferred) {
          if (row.stockistId) {
            await syncApprovedOrdersToDistributorStock(row.stockistId);
          }
        }
      }
    } else if (scope.isDistributor) {
      // Strictly ignore any client query parameters; isolate strictly to logged-in distributor
      const ownStockist = await ensureStockistForDistributor(scope);
      if (!ownStockist) {
        return res.status(200).json({ success: true, data: [] });
      }
      await syncApprovedOrdersToDistributorStock(ownStockist.id);
      where = { stockistId: ownStockist.id };
    } else if (scope.isRetailer) {
      if (!scope.retailer?.stockistId) {
        return res.status(200).json({ success: true, data: [] });
      }
      await syncApprovedOrdersToDistributorStock(scope.retailer.stockistId);
      where = {
        stockistId: scope.retailer.stockistId,
        isAvailableForRetailer: true,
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
  syncApprovedOrdersToDistributorStock,
};
