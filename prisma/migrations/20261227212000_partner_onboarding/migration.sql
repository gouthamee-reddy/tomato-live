ALTER TABLE "User" ADD COLUMN "phone" TEXT;

ALTER TABLE "Restaurant"
ADD COLUMN "address" TEXT,
ADD COLUMN "cuisineType" TEXT;

ALTER TABLE "Rider"
ADD COLUMN "vehicleType" TEXT,
ADD COLUMN "vehicleRegistration" TEXT,
ADD COLUMN "operatingArea" TEXT,
ADD COLUMN "isOnline" BOOLEAN NOT NULL DEFAULT TRUE;
