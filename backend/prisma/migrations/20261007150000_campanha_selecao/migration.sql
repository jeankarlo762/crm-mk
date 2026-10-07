-- Campanhas: destinatários escolhidos individualmente na Prospecção (em vez de filtro por status/nicho/cidade)
ALTER TABLE "Campaign" ADD COLUMN "selecionados" BOOLEAN NOT NULL DEFAULT false;
