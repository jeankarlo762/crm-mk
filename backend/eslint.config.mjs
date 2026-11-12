import js from '@eslint/js'
import tseslint from 'typescript-eslint'

// ── Regras de arquitetura (ver ARCHITECTURE.md) ──
// Em flat config, a última configuração que define uma regra para um arquivo substitui as anteriores,
// então cada bloco abaixo já traz todas as restrições que valem para aquele tipo de arquivo.
const otherModuleInternals = {
  regex: '^\\.\\./(?!\\.\\.)[^/]+/(?!index$).+',
  message: 'Importe outro módulo pelo index.ts dele (ex.: ../tarefas), não por um arquivo interno.',
}
const databaseInRoute = {
  regex: 'shared/config/database$',
  message: 'Rota não acessa o banco: mova a consulta para o service do módulo.',
}
const fastifyInService = {
  name: 'fastify',
  message: 'Service não depende do Fastify: receba um Actor (shared/actor) e lance erros de shared/http/errors.',
}

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      'no-console': 'off',
      // Fora de src/modules: um módulo só é usado pelo index.ts dele.
      'no-restricted-imports': ['error', { patterns: [{ regex: 'modules/[^/]+/.+', message: 'Importe o módulo pelo index.ts dele (ex.: ../modules/tarefas), não por um arquivo interno.' }] }],
    },
  },
  {
    // Dentro de um módulo: nada de arquivo interno de outro módulo.
    files: ['src/modules/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [otherModuleInternals] }] },
  },
  {
    // Rota só faz HTTP: o banco é acessado pelo service.
    files: ['src/modules/**/*.routes.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [otherModuleInternals, databaseInRoute] }] },
  },
  {
    // Service não conhece HTTP: recebe dados validados e um Actor, lança AppError.
    files: ['src/modules/**/*.service.ts'],
    rules: { 'no-restricted-imports': ['error', { paths: [fastifyInService], patterns: [otherModuleInternals] }] },
  },
)
