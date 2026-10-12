-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "monthlyValue" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "setupValue" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "termMonths" INTEGER;

-- CreateTable
CREATE TABLE "Proposal" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "leadId" TEXT,
    "title" TEXT NOT NULL DEFAULT 'Proposta Comercial',
    "clientName" TEXT NOT NULL,
    "clientDocument" TEXT,
    "clientContact" TEXT,
    "clientEmail" TEXT,
    "clientPhone" TEXT,
    "clientAddress" TEXT,
    "scope" TEXT,
    "items" JSONB,
    "monthlyValue" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "setupValue" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "setupInstallments" INTEGER NOT NULL DEFAULT 1,
    "termMonths" INTEGER NOT NULL,
    "paymentDay" INTEGER,
    "startDate" TIMESTAMP(3),
    "validUntil" TIMESTAMP(3),
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Proposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Proposal_number_key" ON "Proposal"("number");

-- CreateIndex
CREATE INDEX "Proposal_leadId_idx" ON "Proposal"("leadId");

-- CreateIndex
CREATE INDEX "Proposal_createdAt_idx" ON "Proposal"("createdAt");

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

