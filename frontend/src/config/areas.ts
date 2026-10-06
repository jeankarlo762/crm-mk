/** Áreas de negócio do Grupo MK: identificam campanhas, prospects, serviços e leads. */
export type Area = 'MK_ARENA' | 'MK_CORE' | 'MK_GROWTH'

export const AREAS: Area[] = ['MK_ARENA', 'MK_CORE', 'MK_GROWTH']

export const AREA_LABEL: Record<Area, string> = { MK_ARENA: 'MK Arena', MK_CORE: 'MK Core', MK_GROWTH: 'MK Growth' }

export const AREA_PILL: Record<Area, string> = {
  MK_ARENA: 'bg-tone-green-bg text-tone-green-fg',
  MK_CORE: 'bg-tone-blue-bg text-tone-blue-fg',
  MK_GROWTH: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400',
}

export const AREA_OPTIONS = AREAS.map((a) => ({ value: a, label: AREA_LABEL[a] }))

export function isArea(v: unknown): v is Area {
  return typeof v === 'string' && (AREAS as string[]).includes(v)
}
