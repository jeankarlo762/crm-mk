# CRM Grupo MK

CRM interno do Grupo MK, construído sobre a mesma stack e o mesmo design do painel Super Admin do ArenaHub.
Este primeiro corte entrega o **módulo Comercial**; outros segmentos entram como novos módulos no mesmo app.

## Stack

| Camada | Tecnologias |
|---|---|
| Backend | Node 20+, Fastify 4, Prisma 5 + PostgreSQL, Zod, JWT (access + refresh), bcryptjs |
| Frontend | React 18, Vite 6, TypeScript, Tailwind 3, Zustand, React Router 6, React Hook Form + Zod, Recharts, dnd-kit, lucide-react |
| Deploy | Railway (nixpacks), um serviço para `backend/` e outro para `frontend/` |

Design: mesmos tokens de cor claro/escuro do ArenaHub, vermelho MK `#B80000` como cor primária,
sidebar escura com grupos recolhíveis e tela de login escura com o selo "MK".

## O que já tem (módulo Comercial)

- **Login** com e-mail/senha, refresh token com rotação (guardado no banco, sobrevive a deploys) e logout que revoga a sessão
- **Dashboard**: leads em aberto, valor no funil, novos leads, ganhos, conversão, tarefas atrasadas; gráficos de funil, leads por dia, origem e ranking por vendedor (período de 7/30/90 dias)
- **Funil (Kanban)** com arrastar-e-soltar, filtro por responsável, tempo na etapa e tarefas abertas em cada card
- **Leads**: listagem com busca e filtros (etapa, responsável, origem), arquivados, criar/editar
- **Detalhe do lead** (painel lateral): troca de etapa, histórico de atividades (anotação, ligação, WhatsApp, e-mail, reunião), tarefas, atalhos de ligar/WhatsApp/e-mail, arquivar/excluir
- **Ganho → Cliente**: mover um lead para uma etapa do tipo *Ganho* cria o cliente automaticamente; etapa *Perdido* exige o motivo
- **Tarefas**: atrasadas / hoje / próximas, vinculadas ou não a um lead
- **Clientes**: lista e edição, com receita recorrente mensal total
- **Usuários** (admin): criar, editar, ativar/desativar, redefinir senha
- **Configurações** (admin): etapas do funil (nome, cor, tipo, ordem)
- **Minha conta**: dados pessoais e troca de senha

### Perfis

| Perfil | Acesso |
|---|---|
| `ADMIN` | Tudo, inclusive usuários e configuração do funil |
| `MANAGER` | Vê e gerencia todo o comercial (atribui leads e tarefas) |
| `SELLER` | Só os próprios leads, tarefas e clientes |

## Rodando localmente

Pré-requisitos: Node 20+ e um PostgreSQL.

```bash
# Backend
cd backend
cp .env.example .env        # ajuste DATABASE_URL, os dois JWT_* e o SEED_ADMIN_*
npm install
npm run db:push             # cria as tabelas
npm run dev                 # http://localhost:3001  (cria funil padrão + admin no 1º boot)

# Frontend (outro terminal)
cd frontend
npm install
npm run dev                 # http://localhost:5173  (o Vite faz proxy de /api para :3001)
```

Entre com o e-mail e a senha definidos em `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.
O admin só é criado se o banco ainda não tiver nenhum usuário.

## Deploy no Railway

Dois serviços, cada um apontando para a sua pasta (`backend/` e `frontend/`), mais um Postgres.

**Backend** — variáveis:

| Variável | Valor |
|---|---|
| `DATABASE_URL` | referência ao Postgres do Railway |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | dois segredos diferentes, 32+ caracteres (`openssl rand -hex 32`) |
| `CORS_ORIGINS` | URL pública do frontend (obrigatório em produção) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | primeiro acesso (depois pode remover) |

O `npm start` roda `prisma db push --skip-generate` antes de subir. Diferente do ArenaHub, **não** usa
`--accept-data-loss`: se uma mudança de schema for destrutiva, o deploy falha em vez de apagar dados.
Quando o CRM tiver dados reais, vale migrar para `prisma migrate`.

**Frontend** — variável de **build**:

| Variável | Valor |
|---|---|
| `VITE_API_URL` | URL pública do backend, sem `/api` (ex.: `https://crm-api.grupomksistemas.com.br`) |

## Estrutura

```
backend/
  prisma/schema.prisma        usuários, funil, leads, atividades, tarefas, clientes
  src/
    config/                   env (validado com Zod) e cliente Prisma
    middlewares/              auth (JWT + perfis) e tratamento de erros
    routes/                   auth, users e o módulo comercial (/api/commercial/*)
    services/auth.service.ts  login, refresh com rotação, logout
    seed.ts                   funil padrão + admin inicial
frontend/
  src/
    config/modules.ts         menu da sidebar por módulo/perfil
    components/               ui/ (mesmos componentes do ArenaHub), layout, LeadDrawer, LeadFormModal
    pages/                    Login, Dashboard, Pipeline, Leads, Tasks, Customers, Users, Settings, Account
    api/                      axios com refresh automático + clientes tipados
```

## Adicionando um novo módulo (Financeiro, Suporte, ...)

1. **Backend**: crie `src/routes/<modulo>.routes.ts` e registre em `src/routes/index.ts` com o prefixo `/api/<modulo>`; modelos novos vão no `schema.prisma`. Auth, usuários e perfis já são compartilhados.
2. **Frontend**: crie as páginas em `src/pages/<Modulo>/`, adicione as rotas em `App.tsx` (dentro do `AppLayout`) e um novo grupo em `src/config/modules.ts` — o item já respeita `roles`.
3. Para restringir um módulo a certos perfis, use `roles` no item do menu e `<RequireAuth roles={[...]}>` na rota (no backend, `requireRole(...)`).

## Atenção

Este código foi escrito em uma sessão sem acesso ao registro do npm, então **ainda não foi instalado, compilado nem executado**.
Foi conferido por revisão e por checagem de sintaxe. No primeiro `npm install && npm run build` podem aparecer
pequenos ajustes de tipo; rode `npm run typecheck` no backend e `npm run build` no frontend antes de publicar.
