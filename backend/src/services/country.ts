// Países em que a prospecção busca leads. Cada um define como o Google é consultado e como o lead é lido.
// Para incluir outro país: acrescente aqui e no seletor da tela de Prospecção (frontend/src/api/lead.api.ts).
export const COUNTRY_CODES = ['BR', 'PT'] as const
export type CountryCode = (typeof COUNTRY_CODES)[number]

interface CountryInfo {
  name: string // usado nas consultas de busca de site ("Arena X Lisboa Portugal")
  region: string // regionCode do Google Places (ISO 3166-1)
  language: string // languageCode do Google Places
  hasUF: boolean // só o Brasil tem UF (estado de 2 letras, tabela do IBGE, DDD)
}

export const COUNTRIES: Record<CountryCode, CountryInfo> = {
  BR: { name: 'Brasil', region: 'BR', language: 'pt-BR', hasUF: true },
  PT: { name: 'Portugal', region: 'PT', language: 'pt-PT', hasUF: false },
}

/** Lê o país gravado no lead; valor desconhecido ou vazio conta como Brasil (todo lead antigo é do Brasil). */
export function countryOf(v: string | null | undefined): CountryCode {
  return (COUNTRY_CODES as readonly string[]).includes(v ?? '') ? (v as CountryCode) : 'BR'
}
