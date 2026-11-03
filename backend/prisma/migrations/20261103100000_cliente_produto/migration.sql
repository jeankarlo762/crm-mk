-- Produto (linha de serviço) do cliente: MK_ARENA | MK_CORE | MK_GROWTH | OUTROS. Nulo = automático (deduzido do vínculo
-- com o ArenaHub, dos itens do contrato e do segmento do lead).
ALTER TABLE "Customer" ADD COLUMN "productLine" TEXT;
