-- Clientes arquivados: saem da lista de Clientes e ficam inativos; podem ser desarquivados
ALTER TABLE "Customer" ADD COLUMN "archivedAt" TIMESTAMP(3);
ALTER TABLE "Customer" ADD COLUMN "archiveReason" TEXT;
CREATE INDEX "Customer_archivedAt_idx" ON "Customer"("archivedAt");
