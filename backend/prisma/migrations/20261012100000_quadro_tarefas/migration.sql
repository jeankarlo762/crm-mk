-- Quadro de tarefas (estilo Trello): listas e cartões. A tarefa vira cartão; sem prazo obrigatório.
ALTER TABLE "Task" ADD COLUMN     "description" TEXT,
ADD COLUMN     "listId" TEXT,
ADD COLUMN     "position" DOUBLE PRECISION NOT NULL DEFAULT 0,
ALTER COLUMN "dueAt" DROP NOT NULL;

CREATE TABLE "TaskList" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "kind" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskList_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TaskList_position_idx" ON "TaskList"("position");
CREATE INDEX "Task_listId_position_idx" ON "Task"("listId", "position");

-- Listas padrão e as tarefas que já existem: abertas em "A fazer", concluídas em "Concluído" (ordem: prazo e criação).
INSERT INTO "TaskList" ("id", "name", "position", "kind") VALUES
  ('tl_a_fazer', 'A fazer', 0, 'OPEN'),
  ('tl_em_andamento', 'Em andamento', 1, 'OPEN'),
  ('tl_concluido', 'Concluído', 2, 'DONE');

UPDATE "Task" SET "listId" = CASE WHEN "done" THEN 'tl_concluido' ELSE 'tl_a_fazer' END;

UPDATE "Task" t SET "position" = r.rn
FROM (SELECT "id", row_number() OVER (PARTITION BY "listId" ORDER BY "dueAt", "createdAt") AS rn FROM "Task") r
WHERE r."id" = t."id";

ALTER TABLE "Task" ADD CONSTRAINT "Task_listId_fkey" FOREIGN KEY ("listId") REFERENCES "TaskList"("id") ON DELETE SET NULL ON UPDATE CASCADE;
