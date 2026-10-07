-- Onboarding de clientes (Suporte) e briefings
ALTER TABLE "Customer"
  ADD COLUMN "onboardingStage" TEXT NOT NULL DEFAULT 'CADASTRO',
  ADD COLUMN "onboardingStageChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "scheduledDeliveryAt" TIMESTAMP(3),
  ADD COLUMN "deliveryMeetLink" TEXT,
  ADD COLUMN "deliveredAt" TIMESTAMP(3),
  ADD COLUMN "provisionedAt" TIMESTAMP(3),
  ADD COLUMN "provisionError" TEXT,
  ADD COLUMN "provisionCredentialsEnc" TEXT;

-- Clientes que já existiam antes deste módulo estão em operação: entram como ATIVO.
UPDATE "Customer" SET "onboardingStage" = 'ATIVO';

CREATE TABLE "BriefingTemplate" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "fields" JSONB NOT NULL DEFAULT '[]',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BriefingTemplate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BriefingTemplate_type_active_idx" ON "BriefingTemplate"("type", "active");

CREATE TABLE "BriefingRequest" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "templateId" TEXT,
  "type" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "templateSnapshot" JSONB NOT NULL,
  "answers" JSONB,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "submittedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BriefingRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BriefingRequest_token_key" ON "BriefingRequest"("token");
CREATE INDEX "BriefingRequest_customerId_type_idx" ON "BriefingRequest"("customerId", "type");
ALTER TABLE "BriefingRequest" ADD CONSTRAINT "BriefingRequest_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BriefingRequest" ADD CONSTRAINT "BriefingRequest_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "BriefingTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
