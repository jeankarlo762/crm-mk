-- País da prospecção (BR | PT). Tudo o que já existe é do Brasil.
ALTER TABLE "Prospect" ADD COLUMN "country" TEXT NOT NULL DEFAULT 'BR';
ALTER TABLE "buscas_log" ADD COLUMN "pais" TEXT NOT NULL DEFAULT 'BR';

DROP INDEX IF EXISTS "buscas_log_nicho_id_cidade_criado_em_idx";
CREATE INDEX "buscas_log_nicho_id_cidade_pais_criado_em_idx" ON "buscas_log"("nicho_id", "cidade", "pais", "criado_em");