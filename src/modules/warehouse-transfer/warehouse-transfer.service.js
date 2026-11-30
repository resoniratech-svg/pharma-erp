const repository = require('./warehouse-transfer.repository');
const prisma = require('../../config/db');

const createWarehouseTransfer = async (data) => {
  return await prisma.$transaction(async (tx) => {
    const { items, ...transferData } = data;

    // 1. Create transfer record
    const transfer = await tx.warehouseTransfer.create({
      data: {
        ...transferData,
        items: items && items.length > 0 ? {
          create: items.map(item => ({
            productId: Number(item.productId),
            batchId: Number(item.batchId),
            quantity: Number(item.quantity)
          }))
        } : undefined
      },
      include: {
        items: true
      }
    });

    // 2. Adjust physical inventory
    if (items && items.length > 0 && (transfer.status === "In Transit" || transfer.status === "Completed")) {
      for (const item of items) {
        const qty = Number(item.quantity);
        if (qty <= 0) continue;

        // Deduct from source warehouse
        const sourceInv = await tx.inventory.findFirst({
          where: {
            warehouseId: Number(transfer.fromWarehouseId),
            batchId: Number(item.batchId)
          }
        });

        if (sourceInv) {
          const newSourceQty = Math.max(0, sourceInv.quantity - qty);
          await tx.inventory.update({
            where: { id: sourceInv.id },
            data: { quantity: newSourceQty }
          });

          await tx.stockMovement.create({
            data: {
              inventoryId: sourceInv.id,
              movementType: "TRANSFER_OUT",
              quantity: qty,
              remarks: `Transferred out to warehouse ${transfer.toWarehouseId} under Transfer ${transfer.transferNo}`
            }
          });
        }

        // If status is Completed, immediately credit to destination warehouse
        if (transfer.status === "Completed") {
          let destInv = await tx.inventory.findFirst({
            where: {
              warehouseId: Number(transfer.toWarehouseId),
              batchId: Number(item.batchId)
            }
          });

          if (!destInv) {
            destInv = await tx.inventory.create({
              data: {
                warehouseId: Number(transfer.toWarehouseId),
                batchId: Number(item.batchId),
                quantity: qty
              }
            });
          } else {
            destInv = await tx.inventory.update({
              where: { id: destInv.id },
              data: { quantity: destInv.quantity + qty }
            });
          }

          await tx.stockMovement.create({
            data: {
              inventoryId: destInv.id,
              movementType: "TRANSFER_IN",
              quantity: qty,
              remarks: `Transferred in from warehouse ${transfer.fromWarehouseId} under Transfer ${transfer.transferNo}`
            }
          });
        }
      }
    }

    return transfer;
  });
};

const getWarehouseTransfers = async () => {
  return repository.findAll();
};

const getWarehouseTransferById = async (id) => {
  return repository.findById(id);
};

const updateWarehouseTransfer = async (id, data) => {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.warehouseTransfer.findUnique({
      where: { id: Number(id) },
      include: { items: true }
    });

    if (!existing) {
      throw new Error(`WarehouseTransfer with ID ${id} not found`);
    }

    const updated = await tx.warehouseTransfer.update({
      where: { id: Number(id) },
      data,
      include: { items: true }
    });

    // If status changed from "In Transit" to "Completed", credit to destination warehouse
    if (existing.status !== "Completed" && updated.status === "Completed" && existing.items) {
      for (const item of existing.items) {
        const qty = Number(item.quantity);
        if (qty <= 0) continue;

        let destInv = await tx.inventory.findFirst({
          where: {
            warehouseId: Number(existing.toWarehouseId),
            batchId: Number(item.batchId)
          }
        });

        if (!destInv) {
          destInv = await tx.inventory.create({
            data: {
              warehouseId: Number(existing.toWarehouseId),
              batchId: Number(item.batchId),
              quantity: qty
            }
          });
        } else {
          destInv = await tx.inventory.update({
            where: { id: destInv.id },
            data: { quantity: destInv.quantity + qty }
          });
        }

        await tx.stockMovement.create({
          data: {
            inventoryId: destInv.id,
            movementType: "TRANSFER_IN",
            quantity: qty,
            remarks: `Completed transfer in from warehouse ${existing.fromWarehouseId} under Transfer ${existing.transferNo}`
          }
        });
      }
    }

    return updated;
  });
};

const deleteWarehouseTransfer = async (id) => {
  return repository.remove(id);
};

module.exports = {
  createWarehouseTransfer,
  getWarehouseTransfers,
  getWarehouseTransferById,
  updateWarehouseTransfer,
  deleteWarehouseTransfer
};
