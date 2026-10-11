// Cor de cada usuário no Calendário. Escolhida em Minha conta; quem ainda não escolheu recebe uma da paleta, estável pelo id.
export const USER_COLOR_PALETTE = ['#f97316', '#0ea5e9', '#8b5cf6', '#16a34a', '#ec4899', '#eab308', '#14b8a6', '#ef4444', '#6366f1', '#84cc16']
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

export function defaultUserColor(id: string): string {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return USER_COLOR_PALETTE[h % USER_COLOR_PALETTE.length]
}

/** Cor efetiva do usuário (a escolhida ou a padrão). */
export function effectiveColor(u: { id: string; color?: string | null }): string {
  return u.color && HEX_COLOR.test(u.color) ? u.color.toLowerCase() : defaultUserColor(u.id)
}
