/**
 * Tira dos logs os segredos que viajam na URL: token do briefing público, segredo do webhook do ZapSign e o code/state do
 * retorno OAuth do Google. Quem lê os logs não deve conseguir usar esses links.
 */
export function redactUrl(url: string | undefined): string | undefined {
  if (!url) return url
  return url
    .replace(/(\/api\/public\/briefing\/)[^/?#]+/i, '$1[redacted]')
    .replace(/(\/webhook\/)[^/?#]+/i, '$1[redacted]')
    .replace(/(\/google-calendar\/callback)\?.*$/i, '$1?[redacted]')
}
