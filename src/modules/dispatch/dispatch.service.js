const repository = require("./dispatch.repository");
const prisma = require("../../config/db");

const normalizeDispatchPayload = (data = {}) => {
  const payload = { ...data };

  if (payload.expectedDeliveryDate !== undefined) {
    if (!payload.expectedDeliveryDate) {
      payload.expectedDeliveryDate = null;
    } else {
      const parsed = new Date(payload.expectedDeliveryDate);
      payload.expectedDeliveryDate = isNaN(parsed.getTime()) ? null : parsed;
    }
  }

  if (payload.dispatchDate !== undefined) {
    if (!payload.dispatchDate) {
      delete payload.dispatchDate;
    } else {
      const parsed = new Date(payload.dispatchDate);
      if (!isNaN(parsed.getTime())) {
        payload.dispatchDate = parsed;
      } else {
        delete payload.dispatchDate;
      }
    }
  }

  if (payload.transportCharges !== undefined) {
    payload.transportCharges =
      payload.transportCharges === "" || payload.transportCharges === null
        ? 0
        : Number(payload.transportCharges) || 0;
  }

  if (payload.warehouseId !== undefined) {
    const whId = Number(payload.warehouseId);
    if (!payload.warehouseId || isNaN(whId) || whId <= 0) {
      delete payload.warehouseId;
    } else {
      payload.warehouseId = whId;
    }
  }

  if (payload.quantity !== undefined && payload.totalQuantity === undefined) {
    payload.totalQuantity = Number(payload.quantity) || 0;
  }

  return payload;
};

const createDispatchService = async (data) => {
  return repository.createDispatchRepo(normalizeDispatchPayload(data));
};

const getDispatchesService = async () => {
  return repository.getDispatchesRepo();
};

const getDispatchByIdService = async (id) => {
  return repository.getDispatchByIdRepo(id);
};

const expandBatchItems = (products) => {
  if (!Array.isArray(products)) return [];
  const expanded = [];
  for (const item of products) {
    if (Array.isArray(item.batchAllocations) && item.batchAllocations.length > 0) {
      for (const alloc of item.batchAllocations) {
        const qty = Number(alloc.dispatchQty ?? alloc.quantity ?? 0);
        if (qty > 0) {
          expanded.push({ ...alloc, quantity: qty });
        }
      }
    } else {
      expanded.push({
        ...item,
        quantity: Number(item.quantity ?? item.dispatchQty ?? 0),
      });
    }
  }
  return expanded;
};

const updateDispatchService = async (id, data) => {
  const currentDispatch = await repository.getDispatchByIdRepo(id);
  if (!currentDispatch) {
    throw new Error("Dispatch not found");
  }

  const normalizedData = normalizeDispatchPayload(data);
  const oldStatus = currentDispatch.status;
  const newStatus = normalizedData.status;

  const updatedDispatch = await repository.updateDispatchRepo(id, normalizedData);

  if (oldStatus !== newStatus) {
    const isTransit = newStatus === "IN_TRANSIT" || newStatus === "In Transit" || newStatus === "Dispatched";
    const isDelivered = newStatus === "DELIVERED" || newStatus === "Delivered";

    if (isTransit) {
      const sourceWarehouseId = currentDispatch.warehouseId;
      const products = expandBatchItems(currentDispatch.products);

      if (sourceWarehouseId && products.length > 0) {
        await prisma.$transaction(async (tx) => {
          for (const item of products) {
            const batchId = Number(item.batchId);
            if (!batchId) continue;

            const existingInv = await tx.inventory.findFirst({
              where: { batchId, warehouseId: sourceWarehouseId }
            });

            if (existingInv) {
              if (existingInv.quantity < Number(item.quantity)) {
                throw new Error(`Insufficient stock for product. Available: ${existingInv.quantity}, Requested: ${item.quantity}`);
              }
              const newQty = existingInv.quantity - Number(item.quantity);
              await tx.inventory.update({
                where: { id: existingInv.id },
                data: { quantity: newQty }
              });

              await tx.stockMovement.create({
                data: {
                  inventoryId: existingInv.id,
                  quantity: Number(item.quantity),
                  movementType: "OUTWARD",
                  remarks: `Dispatched outward under Dispatch No ${currentDispatch.dispatchNo}`
                }
              });
            }
          }
        });
      }
    }

    if (isDelivered) {
      let targetWarehouseCode = "DIST-001";
      if (currentDispatch.customerName) {
        const match = currentDispatch.customerName.match(/DIST-\d+/i);
        if (match) {
          targetWarehouseCode = match[0].toUpperCase();
        } else if (currentDispatch.customerName.includes("DIST-")) {
          targetWarehouseCode = currentDispatch.customerName;
        }
      }

      let targetWarehouse = await prisma.warehouse.findFirst({
        where: { code: targetWarehouseCode }
      });

      if (!targetWarehouse) {
        targetWarehouse = await prisma.warehouse.findFirst({
          where: { code: "DIST-001" }
        });
      }

      const products = expandBatchItems(currentDispatch.products);

      if (targetWarehouse && products.length > 0) {
        await prisma.$transaction(async (tx) => {
          for (const item of products) {
            const batchId = Number(item.batchId);
            if (!batchId) continue;

            let existingInv = await tx.inventory.findFirst({
              where: { batchId, warehouseId: targetWarehouse.id }
            });

            if (!existingInv) {
              existingInv = await tx.inventory.create({
                data: {
                  batchId,
                  warehouseId: targetWarehouse.id,
                  quantity: 0
                }
              });
            }

            const updatedInv = await tx.inventory.update({
              where: { id: existingInv.id },
              data: { quantity: existingInv.quantity + Number(item.quantity) }
            });

            await tx.stockMovement.create({
              data: {
                inventoryId: existingInv.id,
                quantity: Number(item.quantity),
                movementType: "INWARD",
                remarks: `Received inward under Dispatch No ${currentDispatch.dispatchNo}`
              }
            });
          }

          if (currentDispatch.dispatchNo) {
            const outward = await tx.outwardStock.findUnique({
              where: { dispatchNo: currentDispatch.dispatchNo }
            });
            if (outward) {
              await tx.outwardStock.update({
                where: { id: outward.id },
                data: { status: "Delivered" }
              });
            }
          }
        });
      }
    }
  }

  return updatedDispatch;
};

module.exports = {
  createDispatchService,
  getDispatchesService,
  getDispatchByIdService,
  updateDispatchService,
};