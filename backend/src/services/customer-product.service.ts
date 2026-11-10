/**
 * Produto (linha de serviço) do cliente. ArenaHub > Clientes só lista quem tem o produto MK Arena; clientes de MK Core,
 * MK Growth etc. (ex.: sistema sob medida, tráfego pago) ficam fora da lista e do MRR de lá.
 *
 * Ordem de decisão:
 *  1. `Customer.productLine` definido à mão (Comercial > Clientes) sempre vence;
 *  2. arena criada no ArenaHub (`arenahubTenantId`) → MK_ARENA;
 *  3. itens dos contratos não cancelados, comparados com o catálogo de serviços (ou pelo prefixo do nome);
 *     se algum item é do MK Arena, o cliente é MK_ARENA;
 *  4. segmento do lead ou nome do cliente falando de arena/quadra → MK_ARENA;
 *  5. senão, desconhecido (null): fica fora do ArenaHub até alguém definir o produto.
 */
export const PRODUCT_LINES = ['MK_ARENA', 'MK_CORE', 'MK_GROWTH', 'OUTROS'] as const
export type ProductLine = (typeof PRODUCT_LINES)[number]

// O catálogo já usou "ARENAHUB" como grupo; hoje o seed grava "MK_ARENA". Os dois são o mesmo produto.
export function normalizeGroup(group: string | null | undefined): ProductLine | null {
  const g = group?.trim().toUpperCase()
  if (!g) return null
  if (g === 'MK_ARENA' || g === 'ARENAHUB') return 'MK_ARENA'
  return (PRODUCT_LINES as readonly string[]).includes(g) ? (g as ProductLine) : null
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** Grupo de um item de contrato: pelo nome exato no catálogo ou, se não achar, pelo prefixo ("ArenaHub —", "MK Core —"...). */
export function groupOfItem(name: string, catalog: Map<string, ProductLine>): ProductLine | null {
  const n = norm(name)
  const fromCatalog = catalog.get(n)
  if (fromCatalog) return fromCatalog
  if (/^(arena ?hub|mk ?arena)\b/.test(n)) return 'MK_ARENA'
  if (/^mk ?core\b/.test(n)) return 'MK_CORE'
  if (/^mk ?growth\b/.test(n)) return 'MK_GROWTH'
  return null
}

const ARENA_WORDS = /\b(arena|arenas|quadra|quadras|beach|futevolei|padel|society|esportiv[ao]s?)\b/

export interface ProductInput {
  name: string
  productLine: string | null
  arenahubTenantId: string | null
  contracts: { status: string; items: unknown }[]
  lead: { segment: string | null } | null
}

export function resolveProductLine(c: ProductInput, catalog: Map<string, ProductLine>): ProductLine | null {
  const explicit = normalizeGroup(c.productLine)
  if (explicit) return explicit
  if (c.arenahubTenantId) return 'MK_ARENA'

  const found = new Set<ProductLine>()
  for (const ct of c.contracts) {
    if (ct.status === 'CANCELLED' || !Array.isArray(ct.items)) continue
    for (const it of ct.items) {
      const name = it && typeof it === 'object' && 'name' in it ? (it as { name: unknown }).name : null
      const g = typeof name === 'string' ? groupOfItem(name, catalog) : null
      if (g) found.add(g)
    }
  }
  if (found.has('MK_ARENA')) return 'MK_ARENA'
  if (found.size) return [...found][0]

  if (c.lead?.segment && ARENA_WORDS.test(norm(c.lead.segment))) return 'MK_ARENA'
  if (ARENA_WORDS.test(norm(c.name))) return 'MK_ARENA'
  return null
}

/** Mapa nome normalizado → produto, a partir das linhas do catálogo de serviços. */
export function catalogIndex(rows: { name: string; group: string }[]): Map<string, ProductLine> {
  const map = new Map<string, ProductLine>()
  for (const r of rows) {
    const g = normalizeGroup(r.group)
    if (g) map.set(norm(r.name), g)
  }
  return map
}
