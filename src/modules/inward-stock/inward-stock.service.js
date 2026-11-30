const inwardStockRepository = require('./inward-stock.repository');
const prisma = require('../../config/db');

class InwardStockService {
  async createInwardStock(data) {
    const result = await prisma.$transaction(async (tx) => {
      const { items, ...inwardStockData } = data;

      // 1. Create InwardStock record with child items
      const inward = await tx.inwardStock.create({
        data: {
          ...inwardStockData,
          items: items && items.length > 0 ? {
            create: items.map(item => ({
              productId: Number(item.productId),
              batchNo: String(item.batchNo),
              mfgDate: item.mfgDate ? new Date(item.mfgDate) : null,
              expiryDate: item.expiryDate ? new Date(item.expiryDate) : null,
              quantity: Number(item.quantity) || 0,
              ptr: Number(item.ptr) || 0.0,
              mrp: Number(item.mrp) || 0.0,
            }))
          } : undefined
        },
        include: {
          items: {
            include: {
              product: true
            }
          },
          warehouse: true,
          supplier: true
        }
      });

      // 2. Automatically post to physical inventory if status is not Rejected
      if (inward.status !== 'Rejected' && items && items.length > 0) {
        for (const item of items) {
          const qty = Number(item.quantity) || 0;
          if (qty <= 0) continue;

          // Find or create batch
          let batch = await tx.batch.findFirst({
            where: {
              productId: Number(item.productId),
              batchNumber: String(item.batchNo)
            }
          });

          if (!batch) {
            batch = await tx.batch.create({
              data: {
                batchNumber: String(item.batchNo),
                productId: Number(item.productId),
                manufacturingDate: item.mfgDate ? new Date(item.mfgDate) : new Date(),
                expiryDate: item.expiryDate ? new Date(item.expiryDate) : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
                quantity: qty,
                remarks: `Auto-created from GRN ${inward.grnNo}`
              }
            });
          } else {
            batch = await tx.batch.update({
              where: { id: batch.id },
              data: {
                quantity: batch.quantity + qty,
                ...(item.expiryDate ? { expiryDate: new Date(item.expiryDate) } : {}),
                ...(item.mfgDate ? { manufacturingDate: new Date(item.mfgDate) } : {})
              }
            });
          }

          // Find or create inventory in the destination warehouse
          let inv = await tx.inventory.findFirst({
            where: {
              warehouseId: Number(inward.warehouseId),
              batchId: batch.id
            }
          });

          if (!inv) {
            inv = await tx.inventory.create({
              data: {
                warehouseId: Number(inward.warehouseId),
                batchId: batch.id,
                quantity: qty
              }
            });
          } else {
            inv = await tx.inventory.update({
              where: { id: inv.id },
              data: {
                quantity: inv.quantity + qty
              }
            });
          }

          // Create stock movement record for audit
          await tx.stockMovement.create({
            data: {
              inventoryId: inv.id,
              movementType: "INWARD",
              quantity: qty,
              remarks: `Inward GRN receipt under ${inward.grnNo}`
            }
          });
        }
      }

      return inward;
    });

    return result;
  }

  async getAllInwardStocks() {
    return inwardStockRepository.findAll();
  }

  async getInwardStockById(id) {
    return inwardStockRepository.findById(id);
  }

  async updateInwardStock(id, data) {
    const existing = await inwardStockRepository.findById(id);
    const updated = await inwardStockRepository.update(id, data);

    // If status changed to Completed and was not Completed previously, post to inventory
    if (existing && existing.status !== 'Completed' && updated.status === 'Completed') {
      const items = existing.items || [];
      for (const item of items) {
        const qty = Number(item.quantity) || 0;
        if (qty <= 0) continue;

        let batch = await prisma.batch.findFirst({
          where: {
            productId: Number(item.productId),
            batchNumber: String(item.batchNo)
          }
        });

        if (!batch) {
          batch = await prisma.batch.create({
            data: {
              batchNumber: String(item.batchNo),
              productId: Number(item.productId),
              manufacturingDate: item.mfgDate ? new Date(item.mfgDate) : new Date(),
              expiryDate: item.expiryDate ? new Date(item.expiryDate) : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
              quantity: qty,
              remarks: `Created on GRN ${updated.grnNo} completion`
            }
          });
        }

        let inv = await prisma.inventory.findFirst({
          where: {
            warehouseId: Number(updated.warehouseId),
            batchId: batch.id
          }
        });

        if (!inv) {
          inv = await prisma.inventory.create({
            data: {
              warehouseId: Number(updated.warehouseId),
              batchId: batch.id,
              quantity: qty
            }
          });
        } else {
          inv = await prisma.inventory.update({
            where: { id: inv.id },
            data: {
              quantity: inv.quantity + qty
            }
          });
        }

        await prisma.stockMovement.create({
          data: {
            inventoryId: inv.id,
            movementType: "INWARD",
            quantity: qty,
            remarks: `Inward GRN completion under ${updated.grnNo}`
          }
        });
      }
    }

    return updated;
  }

  async syncExistingInwardStocksToInventory() {
    try {
      const inwardStocks = await prisma.inwardStock.findMany({
        where: {
          status: { not: 'Rejected' }
        },
        include: {
          items: true
        }
      });

      let syncedCount = 0;
      for (const inward of inwardStocks) {
        if (!inward.items || inward.items.length === 0) continue;

        for (const item of inward.items) {
          const qty = Number(item.quantity) || 0;
          if (qty <= 0) continue;

          // 1. Find or create Batch
          let batch = await prisma.batch.findFirst({
            where: {
              productId: Number(item.productId),
              batchNumber: String(item.batchNo)
            }
          });

          if (!batch) {
            batch = await prisma.batch.create({
              data: {
                batchNumber: String(item.batchNo),
                productId: Number(item.productId),
                manufacturingDate: item.mfgDate ? new Date(item.mfgDate) : new Date(),
                expiryDate: item.expiryDate ? new Date(item.expiryDate) : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
                quantity: qty,
                remarks: `Auto-synced from GRN ${inward.grnNo}`
              }
            });
          }

          // 2. Check if inventory exists in inward.warehouseId
          let inv = await prisma.inventory.findFirst({
            where: {
              warehouseId: Number(inward.warehouseId),
              batchId: batch.id
            }
          });

          if (!inv) {
            inv = await prisma.inventory.create({
              data: {
                warehouseId: Number(inward.warehouseId),
                batchId: batch.id,
                quantity: qty
              }
            });

            await prisma.stockMovement.create({
              data: {
                inventoryId: inv.id,
                movementType: "INWARD",
                quantity: qty,
                remarks: `Auto-synced physical stock for ${inward.grnNo}`
              }
            });
            syncedCount++;
          }
        }
      }

      return { success: true, syncedCount };
    } catch (error) {
      console.error('[SyncInventory] Error during syncExistingInwardStocksToInventory:', error);
      throw error;
    }
  }
}

module.exports = new InwardStockService();
