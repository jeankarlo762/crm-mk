-- Relatório de campanhas: registra quando o contato respondeu a mensagem da campanha no WhatsApp
ALTER TABLE "CampaignRecipient" ADD COLUMN "repliedAt" TIMESTAMP(3);
ALTER TABLE "CampaignRecipient" ADD COLUMN "lastReplyAt" TIMESTAMP(3);
ALTER TABLE "CampaignRecipient" ADD COLUMN "replyCount" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "CampaignRecipient_status_sentAt_idx" ON "CampaignRecipient"("status", "sentAt");
