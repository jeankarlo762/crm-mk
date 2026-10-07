import type { BriefingField, FieldType } from '../../api/onboarding.api'

export interface WizardStep { key: string; title: string; fields: BriefingField[] }

interface StepDef { key: string; title: string; types: FieldType[] }

// A etapa "Estabelecimento" também recebe qualquer tipo não listado nas demais (campos simples).
const OTHER_STEPS: StepDef[] = [
  { key: 'usuarios', title: 'Usuários', types: ['USERS'] },
  { key: 'quadras', title: 'Quadras e horários', types: ['COURTS_LIST', 'BUSINESS_HOURS', 'TIME_PERIODS'] },
  { key: 'bar', title: 'Bar', types: ['BAR_CATEGORIES', 'BAR_PRODUCTS'] },
  { key: 'marketing', title: 'Marketing', types: ['COUPONS'] },
]

/** Agrupa por fieldType (mantendo a ordem do template dentro de cada etapa); só etapas com campos. */
export function buildSteps(fields: BriefingField[]): WizardStep[] {
  const named = new Set(OTHER_STEPS.flatMap((s) => s.types))
  const steps: WizardStep[] = [
    { key: 'estabelecimento', title: 'Estabelecimento', fields: fields.filter((f) => !named.has(f.fieldType)) },
    ...OTHER_STEPS.map((d) => ({ key: d.key, title: d.title, fields: fields.filter((f) => d.types.includes(f.fieldType)) })),
  ]
  return steps.filter((s) => s.fields.length > 0)
}

export function stepIndexOfField(steps: WizardStep[], fieldId: string): number {
  return steps.findIndex((s) => s.fields.some((f) => f.id === fieldId))
}
