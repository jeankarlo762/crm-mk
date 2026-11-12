# Arquitetura do backend

O backend é organizado **por área do negócio** (módulo), e cada módulo tem as mesmas três camadas.
O objetivo é que qualquer pessoa saiba onde está uma regra só pelo assunto dela.

```
src/
  modules/<área>/        um módulo por área do negócio
    <área>.routes.ts     HTTP
    <área>.schema.ts     validação de entrada (zod) e os tipos que saem dela
    <área>.service.ts    regra de negócio e acesso ao banco
    <área>.service.test.ts
    index.ts             a API pública do módulo
  integrations/<api>/    um cliente por API externa (Asaas, ZapSign, Evolution, Google, Tavily, Meta)
  shared/                o que não pertence a nenhuma área
    config/              env, conexão com o banco
    http/                autenticação, erros, error-handler, validações comuns
    security/            criptografia, senha, token, redação de logs
    actor.ts             quem está executando a ação
    audit.ts             trilha de auditoria
  app.ts  server.ts  routes/index.ts (registro dos prefixos)
```

O módulo [`modules/tarefas`](src/modules/tarefas) é o modelo de referência.

## As camadas

| Camada | Faz | Não faz |
|---|---|---|
| `*.routes.ts` | autentica, valida a entrada com o schema, monta o `Actor`, chama o service, registra auditoria, devolve a resposta | não acessa o banco, não decide regra de negócio |
| `*.service.ts` | regra de negócio, permissões por dono (escopo do vendedor), transações, acesso ao banco pelo Prisma | não importa `fastify`, não conhece `request`/`reply` |
| `*.schema.ts` | schemas zod e os tipos `z.infer` usados pelo service | sem lógica |
| `integrations/*` | conversa com a API externa e traduz a resposta para tipos do CRM | não decide regra de negócio |

Uma rota típica:

```ts
app.patch('/:id', async (request) => {
  const { id } = idParam.parse(request.params)
  return tarefas.updateTask(actorOf(request), id, updateTaskSchema.parse(request.body))
})
```

### Actor

O service recebe um [`Actor`](src/shared/actor.ts) (`id`, `role`, `restricted`) no lugar do `request`.
A rota monta com `actorOf(request)`. Assim a mesma regra roda num worker, num script de `prisma/` ou num teste.

### Erros

O service lança o erro que descreve o problema e o [error-handler](src/shared/http/error-handler.ts) converte no status HTTP:

| Classe | Status |
|---|---|
| `BadRequestError` | 400 |
| `UnauthorizedError` | 401 |
| `ForbiddenError` | 403 |
| `NotFoundError` | 404 |
| `ConflictError` | 409 |

Todas vêm de [`shared/http/errors.ts`](src/shared/http/errors.ts). `httpError(status, msg)` continua existindo para o código
ainda não migrado; código novo usa as classes.

### Banco

O Prisma já é a camada de acesso a dados, então não há `repository` separado. Ele só se justifica se uma consulta
ficar grande ou se repetir em vários services.

Um módulo pode **ler** tabelas de outro para relatórios e painéis. Para **alterar** dados de outro módulo, chame o
service dele pelo `index.ts`, para a regra daquele dado continuar num lugar só.

## Regras que o lint garante

Em [`eslint.config.mjs`](eslint.config.mjs), `npm run lint` falha quando:

- um `*.routes.ts` de módulo importa `shared/config/database`;
- um `*.service.ts` de módulo importa `fastify`;
- um arquivo importa um arquivo interno de outro módulo em vez do `index.ts` dele.

## Criando um módulo

1. `src/modules/<área>/` com `routes`, `schema`, `service` e `index.ts`.
2. Exporte no `index.ts` só o que outros módulos e o `routes/index.ts` precisam.
3. Registre as rotas em [`routes/index.ts`](src/routes/index.ts) importando de `../modules/<área>`.
4. Teste o service com o Prisma mockado (veja `tarefas.service.test.ts`) e o fluxo HTTP em `test/` quando houver permissão envolvida.

Pastas e nomes de módulo ficam em português, porque o domínio do CRM é em português. Funções e variáveis seguem em inglês, como no resto do código.

## Andamento da migração

A migração é feita um módulo por PR, sem mudar comportamento.

- [x] `shared/`, erros tipados, `Actor`, regras de lint, módulo `tarefas`
- [ ] Rotas que ainda acessam o banco: `pipeline` (leads, stages), `clientes`, `contratos` (propostas), `metas`, `dashboard`, `auth`/usuários
- [ ] Demais módulos: `financeiro`, `onboarding`, `campanhas`, `suporte`, `agenda`, `relatorios`, `arenahub`
- [ ] `prospeccao` (o maior) e a extração de `integrations/`

Até lá, `src/routes/` e `src/services/` ainda guardam o código antigo.
