// Gerador de variações de mensagem para campanhas de WhatsApp, a partir da necessidade do cliente.
// Cada objetivo gera 3 variações com tom diferente. {{nome}} é trocado pelo nome do estabelecimento no envio.

export type CampaignObjective = 'landing_page' | 'site' | 'pagina_google'

export const OBJECTIVE_OPTIONS: { value: CampaignObjective; label: string; hint: string }[] = [
  { value: 'landing_page', label: 'Landing page', hint: 'Página única para captar reservas, aulas ou contatos' },
  { value: 'site', label: 'Site', hint: 'Site profissional para quem ainda não tem um' },
  { value: 'pagina_google', label: 'Página no Google', hint: 'Perfil no Google Maps/Meu Negócio para ser encontrado' },
]

export const VARIABLE_OPTIONS: { key: string; label: string; example: string }[] = [
  { key: 'nome', label: 'Nome do estabelecimento', example: 'Arena Beach Sul' },
  { key: 'contato', label: 'Nome do contato', example: 'Carlos' },
  { key: 'cidade', label: 'Cidade', example: 'Curitiba' },
  { key: 'estado', label: 'Estado (UF)', example: 'PR' },
]

const TEMPLATES: Record<CampaignObjective, [string, string, string]> = {
  landing_page: [
    'Oi, tudo bem? Aqui é da Grupo MK. Vi o {{nome}} em {{cidade}} e achei que uma landing page com seus horários, valores e botão direto pro WhatsApp podia trazer mais reservas. Posso te mostrar um exemplo rápido?',
    'Olá! Sou da Grupo MK e crio páginas de captação para negócios como o {{nome}}. É uma página simples, bonita e feita para o cliente te chamar no WhatsApp em um toque. Quer ver como ficaria a do {{nome}}?',
    'Opa, tudo certo? A Grupo MK faz landing pages que transformam quem acha o {{nome}} na internet em cliente de verdade. Posso te enviar um modelo sem compromisso?',
  ],
  site: [
    'Oi, tudo bem? Aqui é da Grupo MK. Procurei o {{nome}} na internet e não encontrei um site seu. Hoje muita gente pesquisa antes de ir ao local. Posso te mostrar como um site profissional ajudaria o {{nome}} a receber mais clientes?',
    'Olá! Sou da Grupo MK. Criamos sites para negócios de {{cidade}} que querem passar mais confiança e aparecer melhor para quem procura. Faz sentido conversar sobre um site para o {{nome}}?',
    'Opa, tudo bem? Notei que o {{nome}} ainda não tem site próprio. A gente cuida de tudo: criação, domínio e publicação, sem dor de cabeça. Quer que eu te explique como funciona?',
  ],
  pagina_google: [
    'Oi, tudo bem? Aqui é da Grupo MK. Vi o {{nome}} no Google e dá para melhorar bastante a sua página: fotos, horários, descrição e avaliações bem cuidadas fazem mais gente te escolher. Posso te mostrar o que ajustaria?',
    'Olá! Sou da Grupo MK e cuido de perfis no Google para negócios de {{cidade}}. Um perfil completo coloca o {{nome}} na frente de quem procura perto e traz mais ligações e visitas. Quer uma análise gratuita?',
    'Opa, tudo certo? Quando alguém busca por perto, o Google mostra primeiro os perfis mais completos. Posso dar uma olhada na página do {{nome}} e te dizer o que falta para aparecer melhor?',
  ],
}

/** Três variações para o objetivo escolhido. `detalhe` (opcional) é uma observação sua, adicionada ao final de cada uma. */
export function generateVariations(objective: CampaignObjective, detalhe?: string): string[] {
  const extra = detalhe?.trim().replace(/\s+/g, ' ')
  const suffix = extra ? ` ${extra.charAt(0).toUpperCase()}${extra.slice(1)}${/[.!?]$/.test(extra) ? '' : '.'}` : ''
  return TEMPLATES[objective].map((t) => `${t}${suffix}`.slice(0, 1000))
}

/** Pré-visualização com dados de exemplo. */
export function previewMessage(message: string): string {
  const values = Object.fromEntries(VARIABLE_OPTIONS.map((v) => [v.key, v.example]))
  return message.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (whole, raw: string) => values[raw.toLowerCase()] ?? whole)
}

export function unknownVariables(message: string): string[] {
  const known = new Set(VARIABLE_OPTIONS.map((v) => v.key))
  return [...message.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => m[1]).filter((k) => !known.has(k.toLowerCase()))
}
