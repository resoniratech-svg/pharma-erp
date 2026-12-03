-- AlterTable ChemistVisit to persist Stockist Visit Entry fields mirroring DoctorVisit
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "stockistType" TEXT;
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "stockistClass" TEXT;
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "businessPotential" TEXT;
ALTER TABLE "ChemistVisit" ADD COLUMN IF NOT EXISTS "samplesGiven" INTEGER;
