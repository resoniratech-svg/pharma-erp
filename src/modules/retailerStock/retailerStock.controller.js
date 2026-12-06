const prisma = require("../../config/db");
const { resolveUserScope } = require("../../utils/accessScope");

const APPROVED_RETAILER_ORDER_STATUSES = [
  "APPROVED",
  "PARTIALLY_PAID",
  "PROCESSING",
  "PARTIALLY_FULFILLED",
  "DISPATCHED",
  "FULFILLED",
  "DELIVERED",
  "COMPLETED",
  "INVOICED",
  "INVOICE GENERATED",
  "Approved",
  "Partially Paid",
  "Processing",
  "Partially Fulfilled",
  "Dispatched",
  "Fulfilled",
  "Delivered",
  "Completed",
  "Invoice Generated",
];

/**
 * Idempotently syncs any pre-existing approved retailer orders
 * (retailerId set, stockTransferred=false) into RetailerStock for that retailer.
 */
const syncApprovedOrdersToRetailerStock = async (retailerId) => {
  if (!retailerId) return;

  const pendingSync = await prisma.retailerOrder.findMany({
    where: {
      retailerId: Number(retailerId),
      stockTransferred: false,
      status: { in: APPROVED_RETAILER_ORDER_STATUSES },
    },
    select: { id: true },
  });

  if (pendingSync.length === 0) return;

  await prisma.$transaction(async (tx) => {
    const ordersToSync = await tx.retailerOrder.findMany({
      where: {
        retailerId: Number(retailerId),
        stockTransferred: false,
        status: { in: APPROVED_RETAILER_ORDER_STATUSES },
      },
      include: {
        orderItems: {
          include: { product: true },
        },
      },
      orderBy: { id: "asc" },
    });

    for (const order of ordersToSync) {
      for (const item of order.orderItems || []) {
        const qty = Number(item.quantity || 0);
        if (qty <= 0 || !item.productId) continue;

        await tx.retailerStock.upsert({
          where: {
            retailerId_productId: {
              retailerId: Number(retailerId),
              productId: item.productId,
            },
          },
          create: {
            companyId: order.companyId || 1,
            retailerId: Number(retailerId),
            productId: item.productId,
            quantity: qty,
            reorderLevel: item.product?.reorderLevel ?? 50,
          },
          update: {
            quantity: { increment: qty },
          },
        });
      }

      await tx.retailerOrder.update({
        where: { id: order.id },
        data: { stockTransferred: true },
      });
    }
  });
};

const getRetailerStock = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    let where = {};

    if (scope.isAdmin || scope.isOperationalStaff) {
      if (req.query.retailerId) {
        const targetId = Number(req.query.retailerId);
        await syncApprovedOrdersToRetailerStock(targetId);
        where.retailerId = targetId;
      } else if (req.query.retailerCode) {
        const r = await prisma.retailer.findFirst({
          where: { code: String(req.query.retailerCode) },
        });
        if (!r) {
          return res.status(200).json({ success: true, data: [] });
        }
        await syncApprovedOrdersToRetailerStock(r.id);
        where.retailerId = r.id;
      } else {
        const untransferred = await prisma.retailerOrder.findMany({
          where: {
            stockTransferred: false,
            retailerId: { not: null },
            status: { in: APPROVED_RETAILER_ORDER_STATUSES },
          },
          select: { retailerId: true },
          distinct: ["retailerId"],
        });
        for (const row of untransferred) {
          if (row.retailerId) {
            await syncApprovedOrdersToRetailerStock(row.retailerId);
          }
        }
      }
    } else if (scope.isRetailer) {
      // Strictly isolate to the logged-in retailer (ignore any client query params)
      if (!scope.retailer) {
        return res.status(200).json({ success: true, data: [] });
      }
      await syncApprovedOrdersToRetailerStock(scope.retailer.id);
      where = { retailerId: scope.retailer.id };
    } else if (scope.isDistributor) {
      const ownStockist = scope.stockist;
      if (!ownStockist) {
        return res.status(200).json({ success: true, data: [] });
      }
      const linkedRetailers = await prisma.retailer.findMany({
        where: { stockistId: ownStockist.id },
        select: { id: true },
      });
      const retailerIds = linkedRetailers.map((r) => r.id);
      if (retailerIds.length === 0) {
        return res.status(200).json({ success: true, data: [] });
      }
      for (const rid of retailerIds) {
        await syncApprovedOrdersToRetailerStock(rid);
      }
      where = { retailerId: { in: retailerIds } };
    } else {
      return res.status(200).json({ success: true, data: [] });
    }

    const rows = await prisma.retailerStock.findMany({
      where,
      include: {
        retailer: {
          include: {
            stockist: true,
          },
        },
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

module.exports = {
  getRetailerStock,
  syncApprovedOrdersToRetailerStock,
};
