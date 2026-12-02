-- AlterTable
ALTER TABLE "RetailerOrder" ADD COLUMN "expectedDeliveryDate" TEXT,
ADD COLUMN "deliveryAddress" TEXT,
ADD COLUMN "remarks" TEXT;

-- CreateTable
CREATE TABLE "DistributorStock" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL DEFAULT 1,
    "stockistId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "reorderLevel" INTEGER NOT NULL DEFAULT 50,
    "isAvailableForRetailer" BOOLEAN NOT NULL DEFAULT true,
    "lastBatchNo" TEXT,
    "lastExpiryDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DistributorStock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DistributorStock_stockistId_productId_key" ON "DistributorStock"("stockistId", "productId");

-- AddForeignKey
ALTER TABLE "DistributorStock" ADD CONSTRAINT "DistributorStock_stockistId_fkey" FOREIGN KEY ("stockistId") REFERENCES "Stockist"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DistributorStock" ADD CONSTRAINT "DistributorStock_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
