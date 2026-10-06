-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "items" JSONB,
ADD COLUMN     "setupFeeInstallments" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "ContractSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "companyName" TEXT NOT NULL DEFAULT 'Grupo MK Sistemas',
    "companyDocument" TEXT NOT NULL DEFAULT '00.000.000/0001-00',
    "companyAddress" TEXT NOT NULL DEFAULT 'Santa Catarina, Brasil',
    "companyEmail" TEXT,
    "signatoryName" TEXT,
    "forumCity" TEXT NOT NULL DEFAULT 'Florianópolis',
    "forumState" TEXT NOT NULL DEFAULT 'SC',
    "lateFeePercent" DECIMAL(65,30) NOT NULL DEFAULT 2,
    "monthlyInterestPercent" DECIMAL(65,30) NOT NULL DEFAULT 1,
    "suspensionAfterDays" INTEGER NOT NULL DEFAULT 15,
    "adjustmentIndex" TEXT NOT NULL DEFAULT 'IPCA',
    "slaPercent" DECIMAL(65,30) NOT NULL DEFAULT 99,
    "supportHours" TEXT NOT NULL DEFAULT 'segunda a sexta, das 8h às 18h, exceto feriados',
    "supportResponseHours" INTEGER NOT NULL DEFAULT 24,
    "noticeDays" INTEGER NOT NULL DEFAULT 30,
    "earlyTerminationPercent" DECIMAL(65,30) NOT NULL DEFAULT 20,
    "dataRetentionDays" INTEGER NOT NULL DEFAULT 30,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceCatalogItem" (
    "id" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "recurrence" TEXT NOT NULL DEFAULT 'MONTHLY',
    "defaultValue" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceCatalogItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ServiceCatalogItem_group_position_idx" ON "ServiceCatalogItem"("group", "position");

