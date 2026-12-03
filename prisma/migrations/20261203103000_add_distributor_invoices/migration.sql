-- AlterTable Invoice to support both Retailer and Distributor invoices
ALTER TABLE "Invoice" ALTER COLUMN "retailerId" DROP NOT NULL;
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "stockistId" INTEGER;
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "invoiceType" TEXT NOT NULL DEFAULT 'RETAILER';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Invoice_retailerId_fkey'
  ) THEN
    ALTER TABLE "Invoice"
      ADD CONSTRAINT "Invoice_retailerId_fkey"
      FOREIGN KEY ("retailerId") REFERENCES "Retailer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Invoice_stockistId_fkey'
  ) THEN
    ALTER TABLE "Invoice"
      ADD CONSTRAINT "Invoice_stockistId_fkey"
      FOREIGN KEY ("stockistId") REFERENCES "Stockist"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
