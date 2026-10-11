-- Funil de vendas (só quem já foi contatado):
--   Reunião agendada → Não compareceu → Proposta enviada → Não retornou proposta → Contrato enviado → Ganho (+ Perdido)
-- Idempotente (casa etapas pelo nome, sem acento/maiúscula). Leads das etapas antigas são movidos, não apagados:
--   Novo / Contato feito / Qualificado → Reunião agendada;  Negociação → Proposta enviada.
-- Etapas personalizadas que não fazem parte da lista ficam como estão (depois das novas, antes de Ganho/Perdido).
DO $$
DECLARE
  names  TEXT[] := ARRAY['Reunião agendada', 'Não compareceu', 'Proposta enviada', 'Não retornou proposta', 'Contrato enviado'];
  colors TEXT[] := ARRAY['#8b5cf6', '#f43f5e', '#f59e0b', '#94a3b8', '#0ea5e9'];
  ids    TEXT[] := ARRAY[]::TEXT[];
  sid    TEXT;
  rec    RECORD;
  i      INTEGER;
  pos    INTEGER := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Stage") THEN
    RETURN; -- banco sem funil: o seed cria o padrão
  END IF;

  FOR i IN 1..array_length(names, 1) LOOP
    SELECT "id" INTO sid FROM "Stage"
    WHERE "kind" = 'OPEN'
      AND translate(lower("name"), 'áàâãäçéèêëíìîïóòôõöúùûü', 'aaaaaceeeeiiiiooooouuuu') = translate(lower(names[i]), 'áàâãäçéèêëíìîïóòôõöúùûü', 'aaaaaceeeeiiiiooooouuuu')
    ORDER BY "position" LIMIT 1;
    IF sid IS NULL THEN
      sid := 'stg_' || md5(random()::text || clock_timestamp()::text || i::text);
      INSERT INTO "Stage" ("id", "name", "color", "position", "kind") VALUES (sid, names[i], colors[i], 0, 'OPEN');
    END IF;
    ids := ids || sid;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM "Stage" WHERE "kind" = 'WON') THEN
    INSERT INTO "Stage" ("id", "name", "color", "position", "kind") VALUES ('stg_' || md5(random()::text || clock_timestamp()::text || 'w'), 'Ganho', '#16a34a', 0, 'WON');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "Stage" WHERE "kind" = 'LOST') THEN
    INSERT INTO "Stage" ("id", "name", "color", "position", "kind") VALUES ('stg_' || md5(random()::text || clock_timestamp()::text || 'l'), 'Perdido', '#dc2626', 0, 'LOST');
  END IF;

  -- Leads das etapas antigas vão para as novas; as antigas, já vazias, saem.
  UPDATE "Lead" SET "stageId" = ids[1]
  WHERE "stageId" IN (SELECT "id" FROM "Stage" WHERE "kind" = 'OPEN' AND translate(lower("name"), 'áàâãäçéèêëíìîïóòôõöúùûü', 'aaaaaceeeeiiiiooooouuuu') IN ('novo', 'contato feito', 'qualificado'));
  UPDATE "Lead" SET "stageId" = ids[3]
  WHERE "stageId" IN (SELECT "id" FROM "Stage" WHERE "kind" = 'OPEN' AND translate(lower("name"), 'áàâãäçéèêëíìîïóòôõöúùûü', 'aaaaaceeeeiiiiooooouuuu') = 'negociacao');
  DELETE FROM "Stage" s
  WHERE s."kind" = 'OPEN'
    AND translate(lower(s."name"), 'áàâãäçéèêëíìîïóòôõöúùûü', 'aaaaaceeeeiiiiooooouuuu') IN ('novo', 'contato feito', 'qualificado', 'negociacao')
    AND NOT EXISTS (SELECT 1 FROM "Lead" l WHERE l."stageId" = s."id");

  -- Ordem final: as 5 etapas novas, as personalizadas em aberto, Ganho(s) e Perdido(s).
  FOR i IN 1..array_length(ids, 1) LOOP
    UPDATE "Stage" SET "position" = pos WHERE "id" = ids[i];
    pos := pos + 1;
  END LOOP;
  FOR rec IN SELECT "id" FROM "Stage" WHERE "kind" = 'OPEN' AND "id" <> ALL (ids) ORDER BY "position", "createdAt" LOOP
    UPDATE "Stage" SET "position" = pos WHERE "id" = rec."id";
    pos := pos + 1;
  END LOOP;
  FOR rec IN SELECT "id" FROM "Stage" WHERE "kind" = 'WON' ORDER BY "position", "createdAt" LOOP
    UPDATE "Stage" SET "position" = pos WHERE "id" = rec."id";
    pos := pos + 1;
  END LOOP;
  FOR rec IN SELECT "id" FROM "Stage" WHERE "kind" = 'LOST' ORDER BY "position", "createdAt" LOOP
    UPDATE "Stage" SET "position" = pos WHERE "id" = rec."id";
    pos := pos + 1;
  END LOOP;
END $$;
