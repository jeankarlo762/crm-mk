export type Role = 'ADMIN' | 'MANAGER' | 'SELLER'

/**
 * Quem está executando a ação. É o que um service recebe no lugar do `request` do Fastify,
 * para a regra de negócio não depender de HTTP (e poder ser chamada por worker, script ou teste).
 */
export interface Actor {
  id: string
  role: Role
  /** Vendedor (SELLER) só enxerga o que é dele; ADMIN e MANAGER enxergam tudo. */
  restricted: boolean
}
