# CRM Grupo MK

CRM interno do Grupo MK, construído sobre a mesma stack e o mesmo design do painel Super Admin do ArenaHub.
Este primeiro corte entrega o **módulo Comercial**; outros segmentos entram como novos módulos no mesmo app.

## Stack

| Camada | Tecnologias |
|---|---|
| Backend | Node 20+, Fastify 4, Prisma 5 + PostgreSQL, Zod, JWT (access + refresh), bcryptjs |
| Frontend | React 18, Vite 6, TypeScript, Tailwind 3, Zustand, React Router 6, React Hook Form + Zod, Recharts, dnd-kit, lucide-react |
| Deploy | Railway (nixpacks), um serviço para `backend/` e outro para `frontend/` |

Design: identidade **Pulso** — tema escuro em grafite por padrão (o claro continua disponível), fonte Sora,
cartões arredondados, botões e abas em pílula e vermelho MK `#B80000` só na ação principal, no item ativo do menu
e no primeiro indicador da tela. Menu lateral flutuante organizado por tipo de trabalho (Início, Tarefas, Agenda;
Vendas, Clientes, Financeiro, ArenaHub; Relatórios e Configurações), com busca única e "Criar" no topo.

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
npm run db:deploy           # aplica as migrations (cria as tabelas)
npm run dev                 # http://localhost:3001  (cria funil padrão + admin no 1º boot)

# Frontend (outro terminal)
cd frontend
npm install
npm run dev                 # http://localhost:5173  (o Vite faz proxy de /api para :3001)
```

Entre com o e-mail e a senha definidos em `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.
O admin só é criado se o banco ainda não tiver nenhum usuário, e o seed **recusa** a senha do
`.env.example` e senhas comuns (mínimo 8 caracteres, com letras e números).

### Qualidade

```bash
# Backend
npm run typecheck           # tipos
npm run lint                # ESLint
npm test                    # Vitest: unitários sempre; integração só com TEST_DATABASE_URL
                            # (banco separado, apagado a cada execução; as migrations são aplicadas sozinhas)

# Frontend
npm run typecheck
npm run lint
npm run build
```

Os testes de integração cobrem autenticação (login, rotação e reuso de refresh token, troca de senha,
desativação) e o escopo por perfil (vendedor só vê o que é dele, gerente reatribui, admin configura).

## Deploy no Railway

Dois serviços, cada um apontando para a sua pasta (`backend/` e `frontend/`), mais um Postgres.

**Backend** — variáveis:

| Variável | Valor |
|---|---|
| `DATABASE_URL` | referência ao Postgres do Railway |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | dois segredos diferentes, 32+ caracteres (`openssl rand -hex 32`) |
| `CORS_ORIGINS` | URL pública do frontend (obrigatório em produção) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | primeiro acesso (depois pode remover) |

O `npm start` roda `prisma migrate deploy` antes de subir: só aplica migrations versionadas em
`prisma/migrations/`. Para mudar o schema: edite `schema.prisma`, rode `npm run db:migrate` localmente
(gera a migration e aplica no seu banco) e commite a pasta gerada.

Ao subir, o backend grava logs JSON em stdout (o header `Authorization` é redigido) e uma trilha de
auditoria (`{"audit": "auth.login", ...}`) para login, falhas, reuso de refresh token, criação/alteração
de usuários, redefinição de senha e exclusões. Filtre por `audit` no painel de logs do Railway.

**Frontend** — variável de **build e runtime**:

| Variável | Valor |
|---|---|
| `VITE_API_URL` | URL pública do backend, sem `/api` (ex.: `https://crm-api.grupomksistemas.com.br`) |

No build ela define para onde o app chama a API; em runtime o `server.mjs` usa a mesma variável para
liberar essa origem na Content-Security-Policy. O servidor estático também envia `X-Frame-Options`,
`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` e `Strict-Transport-Security`.

## Estrutura

```
backend/
  prisma/schema.prisma        usuários, funil, leads, atividades, tarefas, clientes
  prisma/migrations/          histórico versionado do schema (prisma migrate)
  src/
    app.ts                    monta o Fastify (helmet, rate limit, CORS, rotas); usado pelo server e pelos testes
    server.ts                 boot: seed + listen
    modules/<área>/           um módulo por área do negócio: routes, schema, service, index (ver backend/ARCHITECTURE.md)
    shared/config/            env (validado com Zod) e cliente Prisma
    shared/http/              auth (JWT + perfis), erros tipados, error-handler e validações comuns
    shared/security/          bcrypt + política de senha, tokens, criptografia, redação de logs
    shared/audit.ts           trilha de auditoria em JSON no stdout
    routes/ e services/       código ainda não migrado para modules/ (a migração é por módulo)
    seed.ts                   funil padrão + admin inicial
  test/                       Vitest: unitários + integração (app.inject contra um Postgres de teste)
frontend/
  src/
    config/modules.ts         menu da sidebar por módulo/perfil
    components/               ui/ (mesmos componentes do ArenaHub), layout, LeadDrawer, LeadFormModal
    pages/                    Login, Dashboard, Pipeline, Leads, Tasks, Customers, Users, Settings, Account
    api/                      axios com refresh automático + clientes tipados
```

## Adicionando um novo módulo (Financeiro, Suporte, ...)

1. **Backend**: crie `src/modules/<modulo>/` seguindo o [`backend/ARCHITECTURE.md`](backend/ARCHITECTURE.md) (o módulo `tarefas` é o modelo) e registre as rotas em `src/routes/index.ts` com o prefixo `/api/<modulo>`; modelos novos vão no `schema.prisma`. Auth, usuários e perfis já são compartilhados.
2. **Frontend**: crie as páginas em `src/pages/<Modulo>/`, adicione as rotas em `App.tsx` (dentro do `AppLayout`) e um novo grupo em `src/config/modules.ts` — o item já respeita `roles`.
3. Para restringir um módulo a certos perfis, use `roles` no item do menu e `<RequireAuth roles={[...]}>` na rota (no backend, `requireRole(...)`).

## Prospecção e Campanhas (portado do Super Admin do ArenaHub)

Menu **Prospecção** e **Campanhas**, só para `ADMIN` e `MANAGER`. Código vindo do ArenaHub quase sem alteração;
as rotas ficam em `/api/commercial/nichos`, `/api/commercial/prospects` e `/api/commercial/campaigns`.

- **Prospecção**: abas por nicho; busca no Google Places (nicho + cidades) ou importação CSV/XLSX com prévia;
  telefone em E.164 com celular/fixo e "mesmo dono"; score; filtros; ações em massa; exportação CSV/XLSX.
- **Investigação de site**: worker em fila no Postgres que decide se o negócio tem site próprio (Google Place Details,
  Tavily, Instagram/Meta e HTTP), com orçamento rígido por API, cache e tela "Consumo". Na tela Consumo dá para
  **desativar só o Tavily**: a investigação passa a concluir com Google, Instagram/Meta e a leitura dos sites (lead sem
  nenhuma dessas fontes vai para conferência manual). Alimenta o público
  "só quem não tem site" das campanhas.
- **Campanhas**: disparo em massa por WhatsApp via Evolution API (QR code na própria tela, sessão mantida no serviço `evolution-api`),
  variações de mensagem, intervalo entre envios, pausa/retomada; cada envio avança o status de contato do prospect.
- **Diferenças em relação ao ArenaHub**: o responsável do prospect é um usuário do CRM (não mais "Max"/"Jean");
  o painel do prospect tem **Converter em lead do funil**, que cria o lead no Comercial com origem "Prospecção" e
  guarda o vínculo (`convertedLeadId`); repetir devolve o mesmo lead.

**Variáveis** (todas no `.env.example`): `GOOGLE_PLACES_API_KEY`, `TAVILY_API_KEY` (opcional), `META_IG_BUSINESS_ID` +
`META_ACCESS_TOKEN` (opcional), os orçamentos `*_BUDGET` e os ciclos `*_QUOTA_RESET`. Sem orçamento e ciclo o provedor
fica **bloqueado** (nunca opera sem teto); sem a chave do Google a busca falha com mensagem clara. Campanhas não
usam `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` e `WHATSAPP_WEBHOOK_BASE_URL` (respostas chegam pelo webhook
`/api/public/whatsapp/webhook/:segredo`, cadastrado automaticamente ao conectar).

**Migrar os dados do ArenaHub** (prospects, campanhas, evidências, sessão do WhatsApp):

```bash
cd backend
# edite RESPONSAVEL_MAP em prisma/import-from-arenahub.ts (nome no ArenaHub → e-mail do usuário no CRM)
SOURCE_DATABASE_URL=postgresql://...arenahub... npm run db:import-arenahub            # simulação
SOURCE_DATABASE_URL=postgresql://...arenahub... npm run db:import-arenahub -- --apply  # grava (faça backup antes)
```

Ids são preservados e o script usa upsert, então pode ser repetido. Campanhas que estavam rodando chegam pausadas.
Scripts operacionais também portados: `db:reconcile-quota`, `db:reprocess-scores`, `db:reclassify-websites`.

**Evolution API** (serviço `evolution-api` no Railway, imagem `evoapicloud/evolution-api:v2.3.7`, sem domínio público,
dados no schema `evolution_api` do mesmo Postgres, sem Redis). Não suba para a 2.4+ sem checar: ela passou a exigir
ativação de licença. É WhatsApp Web não oficial (usa o Baileys por dentro); o número pode ser bloqueado pelo WhatsApp. Só uma instância do
backend pode rodar (o loop de envio fica em memória). A tabela `WhatsAppAuth` (sessão do antigo Baileys) não é mais usada.

### Estado (UF) das arenas

Quando a busca não informa a UF ("Tubarão" em vez de "Tubarão - SC"), o backend descobre: componentes de endereço do
Google → endereço formatado → tabela de municípios do IBGE pelo nome da cidade (`src/data/municipios-uf.ts`, só quando
o nome existe em uma única UF; "Bom Jesus" e afins ficam sem UF até o endereço resolver). Roda na inserção, no boot
(prospects antigos) e pelo botão **Preencher estados** da Prospecção.

### Alinhamento com o funil de vendas

- Toda campanha tem **área** (MK Arena, MK Core ou MK Growth) e **responsável** obrigatórios. Quem recebe a mensagem
  herda os dois no prospect (sem sobrescrever o que já estava definido à mão).
- Prospect que chega a **Negociando** ou **Fechado** (na tela ou em lote) vira lead do funil automaticamente, na
  primeira etapa aberta, com o responsável como vendedor e a área como segmento. "Converter em lead" continua
  disponível para fazer isso antes.
- A área do prospect também pode ser definida no painel do lead (Prospecção).

## Suporte (tickets)

Menu **Suporte → Tickets**, para todos os perfis (excluir ticket é só `ADMIN`). Substitui a tela de suporte do
Super Admin do ArenaHub, que só tinha ticket + conversa + anexo. Aqui cada ticket tem cliente vinculado (ou só o nome),
contato, categoria, prioridade (Baixa/Normal/Alta/Urgente), responsável, status
(`OPEN → IN_PROGRESS → WAITING_CUSTOMER → RESOLVED → CLOSED`), conversa com anexos de até 2 MB e **notas internas**
que o cliente nunca vê. Primeira resposta pública leva o ticket para "Em andamento"; mudança de status vira
mensagem de sistema; resposta do cliente em ticket resolvido/fechado reabre. A tela atualiza sozinha a cada 30 s.

**Tickets vindos do ArenaHub.** Rotas públicas autenticadas por chave (`SUPPORT_INBOUND_API_KEY`, header `x-api-key`):

| Rota | Uso |
|---|---|
| `POST /api/public/support/tickets` | arena abriu ticket (`externalId`, `externalTenantId`, `tenantName`, `userName`, `userEmail`, `title`, `description`, anexo) |
| `POST /api/public/support/tickets/:externalId/messages` | arena respondeu (`externalId` da mensagem, `authorName`, `body`, anexo) |
| `GET /api/public/support/tickets/:externalId/messages` | ArenaHub lê o status e as respostas públicas da equipe para mostrar à arena |

Tudo idempotente por `externalId`. O ticket é ligado ao cliente do CRM cujo campo **ID no ArenaHub** (tela Clientes)
é igual ao `externalTenantId`; sem isso fica só com o nome da arena. Falta, no ArenaHub, trocar as rotas de suporte dele
por chamadas a estas (é a próxima etapa, no repositório do ArenaHub).

**Migrar os tickets já existentes:**

```bash
cd backend
SOURCE_DATABASE_URL=postgresql://...arenahub... npm run db:import-support-arenahub            # simulação
SOURCE_DATABASE_URL=postgresql://...arenahub... npm run db:import-support-arenahub -- --apply  # grava
```

## Visão geral do cliente

Clicar no card ou na linha de um cliente em qualquer módulo (Suporte → Clientes, Clientes, Clientes arquivados,
Financeiro, cliente de um ticket ou de um contrato) abre a **visão geral** dele, em três abas:

- **Visão geral**: cadastro, etapa da implantação, arena no ArenaHub, entrega, contratos e tickets recentes.
- **Briefing**: respostas do briefing de cadastro.
- **Configuração**: respostas do briefing de configuração.

Nas abas de briefing a equipe pode **editar** as respostas (ou **preencher pelo cliente**), com o mesmo formulário e as
mesmas validações do link público. Se o briefing ainda estava pendente, salvar conta como resposta do cliente: o card
avança de etapa e, na configuração, a arena é criada no ArenaHub. Editar um briefing já respondido só atualiza as
respostas no CRM; o que já foi aplicado na arena se ajusta no ArenaHub.

| Rota | Uso |
|---|---|
| `GET /api/support/customers/:id/overview` | dados da visão geral (cadastro, implantação, contratos, tickets e o último briefing de cada tipo) |
| `PUT /api/support/onboarding/:id/briefings/:type/answers` | equipe grava as respostas (`{ answers }`); `type` = `CADASTRO` ou `CONFIGURACAO` |

## ArenaHub (antigo Super Admin do ArenaHub)

Administração das arenas do ArenaHub, só para `ADMIN`: painel, arenas (criar, editar, módulos liberados, acesso temporário,
link público, ativar/desativar, excluir; detalhe com resumo, quadras e usuários), usuários de todas as arenas, auditoria
global, alertas de falha de envio, master key e integrações globais (Gmail das notificações de reserva e app WhatsApp Cloud).

O CRM não lê o banco do ArenaHub: `/api/arenahub/*` repassa para a API de administração do ArenaHub
(`/api/integrations/crm/admin/*`) com a mesma URL e chave do provisionamento (`ARENAHUB_URL`, `ARENAHUB_PROVISION_API_KEY`).
A lista de rotas repassadas é fechada (`routes/arenahub.routes.ts`), os ids de caminho são validados e cada ação que altera
algo gera um evento de auditoria `arenahub.*`. Na lista de arenas, cada uma mostra o cliente do CRM ligado por
`arenahubTenantId`.

Do ArenaHub para o CRM, com `SUPPORT_INBOUND_API_KEY`: os tickets das arenas entram no Suporte (as respostas voltam para a
arena por sincronização) e o formulário "Tenho interesse" do site cria um lead na primeira etapa do funil, com origem
`Site` (`POST /api/public/site-leads`).

## Financeiro (portado do Super Admin do ArenaHub)

Menu **Financeiro**: *Visão geral* e *Contratos* para `ADMIN`/`MANAGER`; *Integrações* só `ADMIN`. Rotas em
`/api/financial/*` (`financial.routes.ts`) e webhook público em `/api/public/zapsign/webhook/:segredo`.

- **Visão geral**: MRR/ARR somados da mensalidade dos clientes **ativos**, ticket médio, implantação (`setupFee`, contada
  na data em que o lead virou cliente), novos clientes e cancelamentos no período, contagem de contratos por status e
  tabela de faturamento por cliente. Mensalidade, implantação e situação (ativo/cancelado) são editadas em **Clientes**;
  desmarcar "ativo" grava `churnedAt` e tira o cliente do MRR (vendedor não altera a situação).
- **Contratos**: rascunho → enviado (ZapSign) → assinado; ou cancelado. PDF gerado com `pdfkit`: cabeçalho com as
  partes, **tabela de serviços** (itens do catálogo MK Arena / MK Core / MK Growth ou linhas livres, mensal ou único),
  totais, 20 cláusulas padrão (objeto, serviços, implantação, preço, reajuste, inadimplência, vigência, obrigações,
  uso aceitável, propriedade intelectual, confidencialidade, LGPD, responsabilidade, rescisão, aditivos, comunicações,
  assinatura eletrônica, foro) e assinaturas. Implantação parcelável em **até 10x** (parcelas calculadas no PDF).
  As cláusulas podem ser substituídas por contrato (campo "Cláusulas"); o modelo padrão é genérico e deve ser
  revisado juridicamente. Escolher um cliente do CRM preenche o formulário, mas o contrato guarda a cópia (é um
  retrato). Só rascunho edita/exclui; enviado só cancela; assinado é imutável. *Baixa manual* marca assinado sem ZapSign.
- **Financeiro → Configurações** (ADMIN): dados da CONTRATADA (razão social, **CNPJ**, endereço, e-mail, signatário,
  foro) e condições padrão (multa, juros, suspensão, índice de reajuste, SLA, suporte, aviso prévio, multa de rescisão
  antecipada, retenção de dados) que entram nas cláusulas; **catálogo de serviços** (semeado na primeira abertura,
  editável); ZapSign; Asaas; subcontas. Enquanto o CNPJ for o placeholder, o envio para assinatura é bloqueado.
- **ZapSign**: token salvo criptografado (AES-256-GCM com `ENCRYPTION_KEY`, ou `JWT_SECRET` na falta dela). A tela
  mostra a URL do webhook com um segredo gerado uma vez; cadastre-a no painel do ZapSign (evento "documento assinado").
  O webhook responde sempre 200 e ignora segredo errado.
- **Asaas**: API key da conta raiz salva criptografada; "Testar conexão" consulta `/myAccount`. *Subcontas por cliente*
  cria a subconta no Asaas (a apiKey devolvida uma única vez fica criptografada). Como no ArenaHub, ainda não há cobrança
  (boleto/PIX) automática: é a fundação para isso.

Migração dos dados do ArenaHub (contratos, mensalidade/implantação/situação das arenas que tenham o "ID no ArenaHub"
preenchido no cliente, configs ZapSign/Asaas e subcontas):

```bash
SOURCE_DATABASE_URL=postgresql://...arenahub... npm run db:import-financial-arenahub            # simulação
SOURCE_DATABASE_URL=postgresql://...arenahub... SOURCE_ENCRYPTION_KEY=<ENCRYPTION_KEY ou JWT_SECRET do ArenaHub>   npm run db:import-financial-arenahub -- --apply                                                # grava
```

Sem `SOURCE_ENCRYPTION_KEY` os segredos não podem ser lidos: o script pula integrações/subcontas e você cola as chaves
de novo em Integrações.

## Regras de negócio que o backend garante

- Vendedor só cria leads e tarefas para si; não reatribui nem exclui leads.
- Lead que virou cliente (etapa *Ganho*) não pode ser excluído, só arquivado. Excluir apagaria o cliente em cascata.
- Etapa com leads não pode ser excluída nem mudar de tipo.
- Reuso de um refresh token já rotacionado derruba todas as sessões daquele usuário.
- Responsável de lead/tarefa precisa existir e estar ativo.
- Campos de texto têm limite (nomes 120, origem/segmento/título 300, observações 5000 caracteres); valores monetários até R$ 999 milhões.
- Contrato enviado/assinado não é editado nem excluído; só vendedor não muda a situação (ativo/cancelado) de um cliente.

## Pendências conhecidas

- Access e refresh token ficam em `localStorage`. A CSP do frontend reduz o risco de XSS, mas o desenho mais seguro
  é refresh token em cookie `httpOnly` (exige `credentials` no CORS e proteção CSRF). Fica para uma próxima etapa.
- Sem paginação nas listagens (limite de 1000 leads / 500 tarefas por chamada).
- Páginas carregam dados com `useEffect`; migrar para TanStack Query simplifica loading/erro/refetch.
