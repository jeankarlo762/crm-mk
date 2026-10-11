import type { BriefingField } from '../../api/onboarding.api'

// Converte respostas salvas (rascunho ou briefing já enviado) nos valores do formulário. Usado pelo link público
// (Wizard) e pela edição do briefing dentro do CRM.

type Values = Record<string, unknown>

const LIST_TYPES = ['COURTS_LIST', 'BUSINESS_HOURS', 'PAYMENT_FEES', 'BAR_CATEGORIES', 'BAR_PRODUCTS', 'TIME_PERIODS', 'COUPONS', 'USERS']

/** Aplica o rascunho salvo sobre os valores iniciais, ignorando o que vier com tipo incompatível. */
export function mergeSaved(fields: BriefingField[], base: Values, saved: Values): Values {
  const out = { ...base }
  for (const f of fields) {
    const v = saved[f.id]
    if (v === undefined || v === null) continue
    if (LIST_TYPES.includes(f.fieldType)) {
      if (!Array.isArray(v)) continue
      if (f.fieldType === 'BUSINESS_HOURS' && v.length !== 7) continue
      out[f.id] = v
    } else if (f.fieldType === 'BUSINESS_INFO') {
      if (typeof v === 'object' && !Array.isArray(v)) out[f.id] = { ...(base[f.id] as object), ...(v as object) }
    } else if (f.fieldType === 'MULTISELECT') {
      if (Array.isArray(v)) out[f.id] = v
    } else if (f.fieldType === 'BOOLEAN') {
      if (typeof v === 'boolean') out[f.id] = v
    } else if (typeof v === 'string') out[f.id] = v
    else if (typeof v === 'number') out[f.id] = String(v)
  }
  return out
}
