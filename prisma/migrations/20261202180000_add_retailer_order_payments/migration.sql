-- AlterTable RetailerOrder
ALTER TABLE "RetailerOrder" ADD COLUMN IF NOT EXISTS "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID';
ALTER TABLE "RetailerOrder" ADD COLUMN IF NOT EXISTS "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "RetailerOrder" ADD COLUMN IF NOT EXISTS "paymentMode" TEXT;
ALTER TABLE "RetailerOrder" ADD COLUMN IF NOT EXISTS "paymentRef" TEXT;
ALTER TABLE "RetailerOrder" ADD COLUMN IF NOT EXISTS "paidAt" TIMESTAMP(3);

-- CreateTable or AlterTable PaymentCollection
CREATE TABLE IF NOT EXISTS "PaymentCollection" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL DEFAULT 1,
    "invoiceId" INTEGER,
    "retailerOrderId" INTEGER,
    "retailerId" INTEGER,
    "stockistId" INTEGER,
    "orderNumber" TEXT,
    "invoiceNo" TEXT,
    "receiptNumber" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "paymentMode" TEXT NOT NULL,
    "transactionRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentCollection_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "PaymentCollection" ALTER COLUMN "invoiceId" DROP NOT NULL;
ALTER TABLE "PaymentCollection" ADD COLUMN IF NOT EXISTS "companyId" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "PaymentCollection" ADD COLUMN IF NOT EXISTS "retailerOrderId" INTEGER;
ALTER TABLE "PaymentCollection" ADD COLUMN IF NOT EXISTS "retailerId" INTEGER;
ALTER TABLE "PaymentCollection" ADD COLUMN IF NOT EXISTS "stockistId" INTEGER;
ALTER TABLE "PaymentCollection" ADD COLUMN IF NOT EXISTS "orderNumber" TEXT;
ALTER TABLE "PaymentCollection" ADD COLUMN IF NOT EXISTS "invoiceNo" TEXT;
ALTER TABLE "PaymentCollection" ADD COLUMN IF NOT EXISTS "receiptNumber" TEXT;
ALTER TABLE "PaymentCollection" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'COMPLETED';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PaymentCollection_invoiceId_fkey'
  ) THEN
    ALTER TABLE "PaymentCollection"
      ADD CONSTRAINT "PaymentCollection_invoiceId_fkey"
      FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PaymentCollection_retailerOrderId_fkey'
  ) THEN
    ALTER TABLE "PaymentCollection"
      ADD CONSTRAINT "PaymentCollection_retailerOrderId_fkey"
      FOREIGN KEY ("retailerOrderId") REFERENCES "RetailerOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PaymentCollection_retailerId_fkey'
  ) THEN
    ALTER TABLE "PaymentCollection"
      ADD CONSTRAINT "PaymentCollection_retailerId_fkey"
      FOREIGN KEY ("retailerId") REFERENCES "Retailer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PaymentCollection_stockistId_fkey'
  ) THEN
    ALTER TABLE "PaymentCollection"
      ADD CONSTRAINT "PaymentCollection_stockistId_fkey"
      FOREIGN KEY ("stockistId") REFERENCES "Stockist"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
