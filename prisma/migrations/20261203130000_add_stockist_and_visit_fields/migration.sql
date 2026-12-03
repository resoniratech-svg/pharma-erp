-- AlterTable DoctorVisit to persist visitTime, visitType, doctorClass, prescriptionPotential, status
ALTER TABLE "DoctorVisit" ADD COLUMN IF NOT EXISTS "visitTime" TEXT;
ALTER TABLE "DoctorVisit" ADD COLUMN IF NOT EXISTS "visitType" TEXT;
ALTER TABLE "DoctorVisit" ADD COLUMN IF NOT EXISTS "doctorClass" TEXT;
ALTER TABLE "DoctorVisit" ADD COLUMN IF NOT EXISTS "prescriptionPotential" TEXT;
ALTER TABLE "DoctorVisit" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'Completed';

-- AlterTable ChemistVisit to support both Chemist and Stockist visits + visit metadata
ALTER TABLE "ChemistVisit" ALTER COLUMN "chemistId" DROP NOT NULL;
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "stockistId" INTEGER;
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "partyType" TEXT NOT NULL DEFAULT 'CHEMIST';
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "visitTime" TEXT;
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "visitType" TEXT;
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "stockCheck" TEXT;
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "quantity" TEXT;
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'Completed';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ChemistVisit_stockistId_fkey'
  ) THEN
    ALTER TABLE "ChemistVisit"
      ADD CONSTRAINT "ChemistVisit_stockistId_fkey"
      FOREIGN KEY ("stockistId") REFERENCES "Stockist"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
