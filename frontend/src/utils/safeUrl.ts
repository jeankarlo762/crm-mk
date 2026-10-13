/**
 * Só deixa passar links http(s) para <a href>. Links digitados por usuários ou vindos de páginas externas (reunião, site,
 * mapa, PDF...) podem trazer `javascript:`/`data:`: clicar executaria código com a sessão de quem clicou.
 * Devolve undefined quando não é seguro (o <a> fica sem destino).
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined
  try {
    const u = new URL(url.trim())
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : undefined
  } catch {
    return undefined
  }
}
