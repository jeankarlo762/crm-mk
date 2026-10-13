/**
 * Campos do Customer que nunca saem em respostas da API: os logins gerados no provisionamento (criptografados) só são
 * consultados por ADMIN/MANAGER na rota própria, que audita cada acesso.
 */
export function withoutSecrets<T extends { provisionCredentialsEnc?: unknown }>(customer: T): Omit<T, 'provisionCredentialsEnc'> {
  const { provisionCredentialsEnc, ...rest } = customer
  void provisionCredentialsEnc
  return rest
}
