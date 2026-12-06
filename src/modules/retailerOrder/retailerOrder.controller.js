const prisma = require("../../config/db");
const service = require("./retailerOrder.service");
const { resolveUserScope, canAccessRetailerOrder } = require("../../utils/accessScope");
const { syncApprovedOrdersToDistributorStock } = require("../distributorStock/distributorStock.controller");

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

const createRetailerOrder = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);

    let orderNumber = req.body.orderNumber || ("ORD-" + Math.floor(100000 + Math.random() * 900000));
    const existingOrder = await prisma.retailerOrder.findUnique({ where: { orderNumber } });
    if (existingOrder) {
      orderNumber = `${orderNumber}-${Math.floor(100 + Math.random() * 900)}`;
    }

    let retailerId = req.body.retailerId ? Number(req.body.retailerId) : undefined;
    if (isNaN(retailerId)) retailerId = undefined;

    let chemistId = req.body.chemistId ? Number(req.body.chemistId) : undefined;
    if (isNaN(chemistId)) chemistId = undefined;

    let hospitalId = req.body.hospitalId ? Number(req.body.hospitalId) : undefined;
    if (isNaN(hospitalId)) hospitalId = undefined;

    let stockistId = req.body.stockistId ? Number(req.body.stockistId) : undefined;
    if (isNaN(stockistId)) stockistId = undefined;

    if (scope.isDistributor) {
      const ownStockist = await ensureStockistForDistributor(scope);
      if (!ownStockist) {
        return res.status(403).json({ success: false, message: "No distributor profile linked to this account." });
      }
      stockistId = ownStockist.id;
      retailerId = undefined;
    } else if (scope.isRetailer) {
      if (!scope.retailer) {
        return res.status(403).json({ success: false, message: "No retailer profile linked to this account." });
      }
      retailerId = scope.retailer.id;
      // Lock retailer orders to the distributor linked to this retailer whenever assigned
      if (scope.retailer.stockistId) {
        stockistId = scope.retailer.stockistId;
      } else if (!stockistId) {
        const distCode = req.body.distributorCode || req.body.stockistCode;
        if (distCode) {
          const s = await prisma.stockist.findFirst({ where: { code: distCode } });
          if (s) stockistId = s.id;
        }
        if (!stockistId && req.body.distributorName) {
          const s = await prisma.stockist.findFirst({ where: { name: req.body.distributorName } });
          if (s) stockistId = s.id;
        }
      }
    } else {
      // Admin / MR / other staff resolution
      const isArunDemo =
        (req.user && req.user.email === "retailer@pharmaerp.com") ||
        (scope.isAdmin && (req.body.retailerCode === "RET-001" || (req.body.retailerName && req.body.retailerName.toLowerCase().includes("arun"))));

      if (isArunDemo) {
        let demoStockist = await prisma.stockist.findFirst({ where: { code: "DIST-001" } });
        if (!demoStockist) {
          demoStockist = await prisma.stockist.create({
            data: { code: "DIST-001", name: "Metro Pharma Distributors", mobile: "9876543210" },
          });
        }
        stockistId = demoStockist.id;

        let r = await prisma.retailer.findFirst({ where: { code: "RET-001" } });
        if (!r) {
          r = await prisma.retailer.create({
            data: {
              code: "RET-001",
              name: "Arun Patel",
              contactPerson: req.body.contactPerson || "Arun Patel",
              mobile: req.body.mobileNumber || "9876543210",
              address: req.body.deliveryAddress || "123 Health Ave, Bangalore, 560001",
              stockistId: demoStockist.id,
            },
          });
        }
        retailerId = r.id;
      }

      if (!retailerId && req.body.retailerCode) {
        const r = await prisma.retailer.findFirst({ where: { code: req.body.retailerCode } });
        if (r) retailerId = r.id;
      }
      if (!retailerId && (req.body.retailerName || req.body.retailer)) {
        const r = await prisma.retailer.findFirst({ where: { name: req.body.retailerName || req.body.retailer } });
        if (r) retailerId = r.id;
      }

      if (!stockistId) {
        const distCode = req.body.distributorCode || req.body.stockistCode;
        let s = null;
        if (distCode) {
          s = await prisma.stockist.findFirst({ where: { code: distCode } });
        }
        if (!s && req.body.distributorName) {
          s = await prisma.stockist.findFirst({ where: { name: req.body.distributorName } });
        }
        if (!s && distCode) {
          const dist = await prisma.distributor.findFirst({ where: { code: distCode } });
          if (dist) {
            s = await prisma.stockist.create({
              data: {
                code: dist.code,
                name: dist.name,
                mobile: dist.mobile || "0000000000",
                email: dist.email || null,
                address: dist.address || null,
              },
            });
          }
        }
        if (s) stockistId = s.id;
      }

      if (!stockistId && retailerId) {
        const r = await prisma.retailer.findUnique({ where: { id: retailerId } });
        if (r && r.stockistId) stockistId = r.stockistId;
      }
    }

    let mrId = undefined;
    if (scope.isMR || (req.user && req.user.role === "MEDICAL_REPRESENTATIVE")) {
      if (scope.mr) mrId = scope.mr.id;
    }

    let orderItemsCreate = undefined;
    if (Array.isArray(req.body.orderItems) && req.body.orderItems.length > 0) {
      const items = [];
      for (const item of req.body.orderItems) {
        let prodId = item.productId ? Number(item.productId) : undefined;
        if (isNaN(prodId)) prodId = undefined;

        if (!prodId && item.productCode) {
          const p = await prisma.product.findFirst({ where: { code: item.productCode } });
          if (p) prodId = p.id;
        }
        if (!prodId && item.productName) {
          const p = await prisma.product.findFirst({ where: { name: item.productName } });
          if (p) prodId = p.id;
        }
        if (!prodId) {
          let firstProd = await prisma.product.findFirst();
          if (!firstProd) {
            firstProd = await prisma.product.create({
              data: {
                code: item.productCode || 'PRD-GEN',
                name: item.productName || 'General Product',
                mrp: Number(item.rate ?? item.unitPrice ?? 100),
                ptr: Number(item.rate ?? item.unitPrice ?? 80),
                pts: Number(item.rate ?? item.unitPrice ?? 70)
              }
            });
          }
          prodId = firstProd.id;
        }

        const quantity = Number(item.quantity) || 1;
        const rate = Number(item.rate ?? item.unitPrice ?? 0);
        const amount = Number(item.amount ?? item.lineTotal ?? (quantity * rate));

        items.push({
          productId: prodId,
          quantity,
          rate,
          amount
        });
      }

      orderItemsCreate = {
        create: items
      };
    }

    const totalAmount = Number(req.body.totalAmount ?? req.body.netAmount ?? req.body.amount ?? 0);
    const status = req.body.status || 'PENDING';
    const expectedDeliveryDate = req.body.expectedDeliveryDate
      ? String(req.body.expectedDeliveryDate)
      : null;
    const deliveryAddress = (req.body.deliveryAddress || req.body.deliveryLocation)
      ? String(req.body.deliveryAddress || req.body.deliveryLocation)
      : null;
    const remarks = req.body.remarks ? String(req.body.remarks) : null;

    const result = await service.createRetailerOrderService({
      retailerId,
      chemistId,
      hospitalId,
      stockistId,
      mrId,
      totalAmount,
      orderNumber,
      status,
      expectedDeliveryDate,
      deliveryAddress,
      remarks,
      orderItems: orderItemsCreate,
    });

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

const getRetailerOrders = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    let where = {};

    if (scope.isAdmin || scope.isOperationalStaff) {
      where = {};
    } else if (scope.isDistributor) {
      const ownStockist = await ensureStockistForDistributor(scope);
      if (!ownStockist) {
        return res.status(200).json({ success: true, data: [] });
      }
      where = {
        OR: [
          { stockistId: ownStockist.id },
          { retailer: { stockistId: ownStockist.id } },
        ],
      };
    } else if (scope.isRetailer) {
      if (!scope.retailer) {
        return res.status(200).json({ success: true, data: [] });
      }
      where = { retailerId: scope.retailer.id };
    } else if (scope.isHierarchyRole) {
      if (scope.allowedMrIds.length === 0) {
        return res.status(200).json({ success: true, data: [] });
      }
      where = { mrId: { in: scope.allowedMrIds } };
    } else {
      return res.status(200).json({ success: true, data: [] });
    }

    const result = await service.getRetailerOrdersService(where);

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

const getRetailerOrderById = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const result = await service.getRetailerOrderByIdService(Number(req.params.id));
    if (!result) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    if (!canAccessRetailerOrder(scope, result)) {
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

const APPROVAL_STATUSES = new Set([
  "APPROVED",
  "PARTIALLY_PAID",
  "PROCESSING",
  "DISPATCHED",
  "INVOICE GENERATED",
  "INVOICED",
  "DELIVERED",
  "FULFILLED",
  "COMPLETED",
]);
const ALREADY_TRANSFERRED_STATUSES = new Set([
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
]);

const updateRetailerOrder = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const id = Number(req.params.id);
    const existing = await service.getRetailerOrderByIdService(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    if (!canAccessRetailerOrder(scope, existing)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const updateData = {};
    if (req.body.status !== undefined) updateData.status = req.body.status;
    if (req.body.totalAmount !== undefined) updateData.totalAmount = Number(req.body.totalAmount);
    if (req.body.remarks !== undefined) updateData.remarks = String(req.body.remarks);
    if (req.body.expectedDeliveryDate !== undefined) {
      updateData.expectedDeliveryDate = req.body.expectedDeliveryDate
        ? String(req.body.expectedDeliveryDate)
        : null;
    }
    if (req.body.deliveryAddress !== undefined || req.body.deliveryLocation !== undefined) {
      const addr = req.body.deliveryAddress ?? req.body.deliveryLocation;
      updateData.deliveryAddress = addr ? String(addr) : null;
    }
    if (scope.isAdmin || scope.isOperationalStaff) {
      if (req.body.stockistId !== undefined) updateData.stockistId = Number(req.body.stockistId);
      if (req.body.retailerId !== undefined) updateData.retailerId = Number(req.body.retailerId);
    }

    const existingStatusUpperPre = String(existing.status || "").trim().toUpperCase();
    if (existingStatusUpperPre === "DRAFT" && Array.isArray(req.body.orderItems) && req.body.orderItems.length > 0) {
      const replacementItems = [];
      for (const item of req.body.orderItems) {
        let prodId = item.productId ? Number(item.productId) : undefined;
        if (isNaN(prodId)) prodId = undefined;
        if (!prodId && item.productCode) {
          const p = await prisma.product.findFirst({ where: { code: item.productCode } });
          if (p) prodId = p.id;
        }
        if (!prodId && item.productName) {
          const p = await prisma.product.findFirst({ where: { name: item.productName } });
          if (p) prodId = p.id;
        }
        if (prodId) {
          const quantity = Number(item.quantity) || 1;
          const rate = Number(item.rate ?? item.unitPrice ?? 0);
          const amount = Number(item.amount ?? item.lineTotal ?? quantity * rate);
          replacementItems.push({ productId: prodId, quantity, rate, amount });
        }
      }
      if (replacementItems.length > 0) {
        updateData.orderItems = { deleteMany: {}, create: replacementItems };
      }
    }

    const effectiveStockistId = existing.stockistId || existing.retailer?.stockistId || null;
    const isDistributorPurchaseOrder = Boolean(
      existing.stockistId && !existing.retailerId && !existing.chemistId && !existing.hospitalId
    );
    const isRetailerOrder = Boolean(existing.retailerId);
    const isRetailerOrderToDistributor = Boolean(isRetailerOrder && effectiveStockistId);
    const incomingStatusUpper =
      req.body.status !== undefined ? String(req.body.status).trim().toUpperCase() : "";
    const existingStatusUpper = String(existing.status || "").trim().toUpperCase();
    const shouldTransferDistributorStock =
      isDistributorPurchaseOrder &&
      APPROVAL_STATUSES.has(incomingStatusUpper) &&
      !existing.stockTransferred &&
      !ALREADY_TRANSFERRED_STATUSES.has(existingStatusUpper);
    const shouldTransferRetailerStock =
      isRetailerOrderToDistributor &&
      APPROVAL_STATUSES.has(incomingStatusUpper) &&
      !existing.stockTransferred &&
      !ALREADY_TRANSFERRED_STATUSES.has(existingStatusUpper);

    const DISTRIBUTOR_ADMIN_ACTION_STATUSES = new Set([
      "APPROVED",
      "PARTIALLY_PAID",
      "FULFILLED",
      "REJECTED",
      "ON_HOLD",
      "INVOICE GENERATED",
      "INVOICED",
      "DISPATCHED",
      "DELIVERED",
    ]);
    if (
      isDistributorPurchaseOrder &&
      DISTRIBUTOR_ADMIN_ACTION_STATUSES.has(incomingStatusUpper) &&
      !(scope.isAdmin || scope.isOperationalStaff)
    ) {
      return res.status(403).json({
        success: false,
        message: "Only Super Admin or authorized operations staff can approve distributor orders.",
      });
    }

    if (
      isDistributorPurchaseOrder &&
      ["DISPATCHED", "DELIVERED", "INVOICE GENERATED", "INVOICED", "FULFILLED"].includes(incomingStatusUpper)
    ) {
      const paymentStatusUpper = String(existing.paymentStatus || "UNPAID").trim().toUpperCase();
      if (paymentStatusUpper !== "PAID") {
        return res.status(400).json({
          success: false,
          message: "Distributor payment must be completed before dispatching or invoicing this order.",
        });
      }
    }

    const RETAILER_DISTRIBUTOR_ACTION_STATUSES = new Set([
      "APPROVED",
      "PARTIALLY_PAID",
      "FULFILLED",
      "REJECTED",
      "ON_HOLD",
      "INVOICE GENERATED",
      "INVOICED",
      "DISPATCHED",
      "DELIVERED",
    ]);
    if (isRetailerOrder && RETAILER_DISTRIBUTOR_ACTION_STATUSES.has(incomingStatusUpper)) {
      const ownStockist = scope.isDistributor ? await ensureStockistForDistributor(scope) : null;
      const canApproveRetailerOrder =
        scope.isAdmin ||
        scope.isOperationalStaff ||
        Boolean(
          scope.isDistributor &&
            ownStockist &&
            (!effectiveStockistId || ownStockist.id === effectiveStockistId)
        );
      if (!canApproveRetailerOrder) {
        return res.status(403).json({
          success: false,
          message: "Only the assigned distributor or authorized staff can approve this retailer order.",
        });
      }
      if (scope.isDistributor && ownStockist && !existing.stockistId) {
        updateData.stockistId = ownStockist.id;
      }
      if (
        isRetailerOrderToDistributor &&
        ["DISPATCHED", "DELIVERED", "INVOICE GENERATED", "INVOICED"].includes(incomingStatusUpper) &&
        !(scope.isAdmin || scope.isOperationalStaff)
      ) {
        const paymentStatusUpper = String(existing.paymentStatus || "UNPAID").trim().toUpperCase();
        if (paymentStatusUpper !== "PAID") {
          return res.status(400).json({
            success: false,
            message: "Retailer payment must be completed before dispatching this order.",
          });
        }
      }
    }

    if (shouldTransferDistributorStock) {
      const result = await prisma.$transaction(async (tx) => {
        const order = await tx.retailerOrder.findUnique({
          where: { id },
          include: {
            orderItems: {
              include: { product: true },
            },
          },
        });
        if (!order) {
          throw new Error("Order not found");
        }
        const currentStatusUpper = String(order.status || "").trim().toUpperCase();
        if (order.stockTransferred || ALREADY_TRANSFERRED_STATUSES.has(currentStatusUpper)) {
          return tx.retailerOrder.update({
            where: { id },
            data: updateData,
            include: {
              retailer: true,
              chemist: true,
              hospital: true,
              stockist: true,
              orderItems: { include: { product: true } },
            },
          });
        }

        for (const item of order.orderItems || []) {
          const requestedQty = Number(item.quantity || 0);
          if (requestedQty <= 0) continue;

          const invRows = await tx.inventory.findMany({
            where: {
              quantity: { gt: 0 },
              batch: { productId: item.productId },
            },
            include: { batch: true },
            orderBy: [
              { batch: { expiryDate: "asc" } },
              { id: "asc" },
            ],
          });

          const totalAvailable = invRows.reduce((sum, r) => sum + Number(r.quantity || 0), 0);
          if (totalAvailable < requestedQty) {
            const pName = item.product?.name || `Product #${item.productId}`;
            const pCode = item.product?.code ? ` (${item.product.code})` : "";
            throw new Error(
              `Insufficient company stock for ${pName}${pCode}: requested ${requestedQty}, available ${totalAvailable}.`
            );
          }

          let remaining = requestedQty;
          let pickedBatchNo = null;
          let pickedExpiryDate = null;

          for (const inv of invRows) {
            if (remaining <= 0) break;
            const take = Math.min(remaining, Number(inv.quantity || 0));
            if (take <= 0) continue;

            if (!pickedBatchNo && inv.batch) {
              pickedBatchNo = inv.batch.batchNumber || null;
              pickedExpiryDate = inv.batch.expiryDate || null;
            }

            await tx.inventory.update({
              where: { id: inv.id },
              data: { quantity: Number(inv.quantity) - take },
            });

            await tx.stockMovement.create({
              data: {
                companyId: order.companyId || 1,
                inventoryId: inv.id,
                movementType: "OUTWARD_DISTRIBUTOR_ORDER",
                quantity: -take,
                remarks: `Approved distributor order ${order.orderNumber}`,
              },
            });

            remaining -= take;
          }

          await tx.distributorStock.upsert({
            where: {
              stockistId_productId: {
                stockistId: order.stockistId,
                productId: item.productId,
              },
            },
            create: {
              companyId: order.companyId || 1,
              stockistId: order.stockistId,
              productId: item.productId,
              quantity: requestedQty,
              reorderLevel: item.product?.reorderLevel ?? 50,
              isAvailableForRetailer: true,
              lastBatchNo: pickedBatchNo,
              lastExpiryDate: pickedExpiryDate,
            },
            update: {
              quantity: { increment: requestedQty },
              ...(pickedBatchNo ? { lastBatchNo: pickedBatchNo } : {}),
              ...(pickedExpiryDate ? { lastExpiryDate: pickedExpiryDate } : {}),
            },
          });
        }

        return tx.retailerOrder.update({
          where: { id },
          data: {
            ...updateData,
            stockTransferred: true,
          },
          include: {
            retailer: true,
            chemist: true,
            hospital: true,
            stockist: true,
            orderItems: { include: { product: true } },
          },
        });
      });

      return res.status(200).json({
        success: true,
        data: result,
      });
    }

    if (shouldTransferRetailerStock) {
      await syncApprovedOrdersToDistributorStock(effectiveStockistId);

      const result = await prisma.$transaction(async (tx) => {
        const order = await tx.retailerOrder.findUnique({
          where: { id },
          include: {
            retailer: true,
            orderItems: {
              include: { product: true },
            },
          },
        });
        if (!order) {
          throw new Error("Order not found");
        }
        const txStockistId = order.stockistId || order.retailer?.stockistId || effectiveStockistId;
        const currentStatusUpper = String(order.status || "").trim().toUpperCase();
        if (order.stockTransferred || ALREADY_TRANSFERRED_STATUSES.has(currentStatusUpper)) {
          return tx.retailerOrder.update({
            where: { id },
            data: updateData,
            include: {
              retailer: true,
              chemist: true,
              hospital: true,
              stockist: true,
              orderItems: { include: { product: true } },
            },
          });
        }

        for (const item of order.orderItems || []) {
          const requestedQty = Number(item.quantity || 0);
          if (requestedQty <= 0) continue;

          const distStock = await tx.distributorStock.findUnique({
            where: {
              stockistId_productId: {
                stockistId: txStockistId,
                productId: item.productId,
              },
            },
          });

          const available = Number(distStock?.quantity || 0);
          if (!distStock || available < requestedQty) {
            const pName = item.product?.name || `Product #${item.productId}`;
            const pCode = item.product?.code ? ` (${item.product.code})` : "";
            throw new Error(
              `Insufficient distributor stock for ${pName}${pCode}: requested ${requestedQty}, available ${available}.`
            );
          }

          await tx.distributorStock.update({
            where: { id: distStock.id },
            data: { quantity: available - requestedQty },
          });

          await tx.retailerStock.upsert({
            where: {
              retailerId_productId: {
                retailerId: order.retailerId,
                productId: item.productId,
              },
            },
            create: {
              companyId: order.companyId || 1,
              retailerId: order.retailerId,
              productId: item.productId,
              quantity: requestedQty,
              reorderLevel: item.product?.reorderLevel ?? 50,
              lastBatchNo: distStock.lastBatchNo || null,
              lastExpiryDate: distStock.lastExpiryDate || null,
            },
            update: {
              quantity: { increment: requestedQty },
              ...(distStock.lastBatchNo ? { lastBatchNo: distStock.lastBatchNo } : {}),
              ...(distStock.lastExpiryDate ? { lastExpiryDate: distStock.lastExpiryDate } : {}),
            },
          });
        }

        return tx.retailerOrder.update({
          where: { id },
          data: {
            ...updateData,
            stockTransferred: true,
          },
          include: {
            retailer: true,
            chemist: true,
            hospital: true,
            stockist: true,
            orderItems: { include: { product: true } },
          },
        });
      });

      return res.status(200).json({
        success: true,
        data: result,
      });
    }

    const result = await service.updateRetailerOrderService(
      id,
      updateData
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

const deleteRetailerOrder = async (req, res) => {
  try {
    const scope = await resolveUserScope(req);
    const id = Number(req.params.id);
    const existing = await service.getRetailerOrderByIdService(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    if (!canAccessRetailerOrder(scope, existing)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    await service.deleteRetailerOrderService(id);

    res.status(200).json({
      success: true,
      message: "Retailer Order deleted successfully",
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

module.exports = {
  createRetailerOrder,
  getRetailerOrders,
  getRetailerOrderById,
  updateRetailerOrder,
  deleteRetailerOrder,
};
