-- Add purchasedModules array to CompanySubscription for database-backed tenant module assignment
ALTER TABLE "CompanySubscription"
ADD COLUMN IF NOT EXISTS "purchasedModules" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
