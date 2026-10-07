import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { submitPublicBriefing, type BriefingField, type PublicBriefing } from '../../api/onboarding.api'
import { DynamicForm, buildAnswers, buildInitialValues } from './DynamicForm'
import { Stepper, SaveIndicator } from './Stepper'
import { Button } from './ui'
import { buildSteps, stepIndexOfField } from './steps'
import { clearLocalDraft, readLocalDraft, useDraftSaver } from './useDraftSaver'
import {
  categoriesFrom, serverErrorsToIssues, validateField, validateFields,
  type FormErrors, type ServerErrorItem,
} from './validation'

type Values = Record<string, unknown>

const LIST_TYPES = ['COURTS_LIST', 'BUSINESS_HOURS', 'PAYMENT_FEES', 'BAR_CATEGORIES', 'BAR_PRODUCTS', 'TIME_PERIODS', 'COUPONS', 'USERS']

/** Aplica o rascunho salvo sobre os valores iniciais, ignorando o que vier com tipo incompatível. */
function mergeSaved(fields: BriefingField[], base: Values, saved: Values): Values {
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

function initialState(token: string, data: PublicBriefing, stepCount: number): { values: Values; step: number } {
  const base = buildInitialValues({ name: data.name, fields: data.fields })
  const server = data.answers && Object.keys(data.answers).length > 0 ? { answers: data.answers, step: data.step } : null
  const local = readLocalDraft(token)
  // O servidor pode não informar a data do rascunho: nesse caso o local (gravado a cada mudança) é o mais recente.
  const serverAt = data.draftSavedAt ? Date.parse(data.draftSavedAt) : NaN
  const useLocal = !!local && (!server || Number.isNaN(serverAt) || local.savedAt > serverAt)
  const picked = useLocal ? local : server
  if (!picked) return { values: base, step: 0 }
  const step = Math.min(Math.max(Number(picked.step) || 0, 0), Math.max(stepCount - 1, 0))
  return { values: mergeSaved(data.fields, base, picked.answers as Values), step }
}

interface WizardProps {
  token: string
  data: PublicBriefing
  onDone: () => void
  onAlreadySubmitted: () => void
}

export function Wizard({ token, data, onDone, onAlreadySubmitted }: WizardProps) {
  const steps = useMemo(() => buildSteps(data.fields), [data.fields])
  const multi = steps.length > 1
  const init = useRef(initialState(token, data, steps.length))
  const [values, setValues] = useState<Values>(init.current.values)
  const [step, setStep] = useState(init.current.step)
  const [maxVisited, setMaxVisited] = useState(init.current.step)
  const [errors, setErrors] = useState<FormErrors>({})
  const [serverList, setServerList] = useState<ServerErrorItem[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [scrollTick, setScrollTick] = useState(0)
  const valuesRef = useRef(values)
  const stepRef = useRef(step)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)
  const draft = useDraftSaver(token)

  const current = steps[step]
  const categories = useMemo(() => categoriesFrom(data.fields, values), [data.fields, values])
  const errorSteps = useMemo(() => {
    const set = new Set<number>()
    for (const id of Object.keys(errors)) { const i = stepIndexOfField(steps, id); if (i >= 0) set.add(i) }
    return set
  }, [errors, steps])

  function handleChange(fieldId: string, value: unknown) {
    const next = { ...valuesRef.current, [fieldId]: value }
    valuesRef.current = next
    setValues(next)
    draft.update(next, stepRef.current)
    if (errors[fieldId]) {
      // reavalia só o campo editado para a mensagem acompanhar a correção
      const field = data.fields.find((f) => f.id === fieldId)
      const res = field ? validateField(field, value, { categories: categoriesFrom(data.fields, next) }) : null
      setErrors((prev) => {
        const copy = { ...prev }
        if (res) copy[fieldId] = res; else delete copy[fieldId]
        return copy
      })
    }
    setServerList((prev) => (prev.some((e) => e.fieldId === fieldId) ? prev.filter((e) => e.fieldId !== fieldId) : prev))
  }

  function goTo(index: number) {
    const clamped = Math.min(Math.max(index, 0), steps.length - 1)
    stepRef.current = clamped
    setStep(clamped)
    setMaxVisited((m) => Math.max(m, clamped))
    draft.update(valuesRef.current, clamped)
    draft.flush()
  }

  function requestScroll() { setScrollTick((t) => t + 1) }

  function handleBack() { goTo(step - 1) } // Voltar nunca valida

  function handleContinue() {
    const stepErrors = validateFields(current.fields, valuesRef.current, data.fields)
    if (Object.keys(stepErrors).length > 0) {
      setErrors((prev) => {
        const copy = { ...prev }
        for (const f of current.fields) delete copy[f.id]
        return { ...copy, ...stepErrors }
      })
      requestScroll()
      toast.error('Corrija os campos destacados para continuar')
      return
    }
    setErrors((prev) => {
      const copy = { ...prev }
      for (const f of current.fields) delete copy[f.id]
      return copy
    })
    goTo(step + 1)
  }

  async function handleSubmit() {
    const all = validateFields(data.fields, valuesRef.current)
    if (Object.keys(all).length > 0) {
      setErrors(all)
      const firstId = data.fields.find((f) => all[f.id])?.id
      const idx = firstId ? stepIndexOfField(steps, firstId) : step
      if (idx !== step) goTo(idx)
      requestScroll()
      toast.error('Há campos para corrigir antes de enviar')
      return
    }
    setSubmitting(true)
    draft.pause()
    try {
      await submitPublicBriefing(token, buildAnswers({ name: data.name, fields: data.fields }, valuesRef.current) as Record<string, unknown>)
      clearLocalDraft(token)
      onDone()
    } catch (err) {
      draft.resume()
      const resp = (err as { response?: { status?: number; data?: { message?: string; errors?: ServerErrorItem[] } } })?.response
      if (resp?.status === 409) { clearLocalDraft(token); onAlreadySubmitted(); return }
      const list = resp?.status === 400 && Array.isArray(resp.data?.errors) ? resp.data!.errors! : []
      if (list.length > 0) {
        const issues = serverErrorsToIssues(list)
        setServerList(list)
        setErrors(issues)
        const first = list.find((e) => e.fieldId && stepIndexOfField(steps, e.fieldId) >= 0)
        if (first?.fieldId) goTo(stepIndexOfField(steps, first.fieldId))
        requestScroll()
        toast.error(resp?.data?.message ?? 'Corrija os itens indicados e envie novamente')
      } else {
        toast.error(resp?.data?.message ?? 'Erro ao enviar as respostas. Tente novamente.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  // Foco no título ao trocar de etapa.
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    window.scrollTo({ top: 0 })
    titleRef.current?.focus({ preventScroll: true })
  }, [step])

  // Rola até o primeiro erro inline (depois da renderização da etapa certa).
  useEffect(() => {
    if (scrollTick === 0) return
    const el = document.querySelector('[data-field-error]')
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [scrollTick])

  const isLast = step === steps.length - 1
  const labelOf = (id?: string) => data.fields.find((f) => f.id === id)?.label

  if (steps.length === 0) {
    return <p className="text-sm text-gray-400 text-center py-8">Este formulário ainda não tem perguntas configuradas.</p>
  }

  return (
    <>
      {multi && (
        <Stepper
          titles={steps.map((s) => s.title)}
          current={step}
          maxVisited={maxVisited}
          errorSteps={errorSteps}
          status={draft.status}
          onSelect={goTo}
        />
      )}
      <main className="max-w-xl mx-auto px-4 py-6">
        {multi && (
          <h2 ref={titleRef} tabIndex={-1} className="text-lg font-bold text-gray-900 mb-4 focus:outline-none">
            {current.title}
          </h2>
        )}

        {serverList.length > 0 && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <p className="font-semibold">Não foi possível enviar. Corrija:</p>
            <ul className="mt-1 list-disc pl-5 space-y-0.5">
              {serverList.map((e, i) => (
                <li key={i}>{labelOf(e.fieldId) ? `${labelOf(e.fieldId)}: ` : ''}{e.message}</li>
              ))}
            </ul>
          </div>
        )}

        <DynamicForm fields={current.fields} values={values} errors={errors} categories={categories} onChange={handleChange} />

        {!multi && <div className="mt-2"><SaveIndicator status={draft.status} /></div>}

        <div className="mt-6 pb-10 flex items-center gap-3">
          {multi && step > 0 && (
            <Button type="button" variant="secondary" onClick={handleBack} disabled={submitting} aria-label="Voltar para a etapa anterior">
              <ArrowLeft size={16} /> Voltar
            </Button>
          )}
          {isLast ? (
            <Button
              type="button" onClick={handleSubmit} loading={submitting}
              aria-label={multi ? 'Enviar briefing' : 'Enviar respostas'}
              className="flex-1 py-3 text-base shadow-lg shadow-orange-500/30"
            >
              <CheckCircle size={18} /> {multi ? 'Enviar briefing' : 'Enviar respostas'}
            </Button>
          ) : (
            <Button type="button" onClick={handleContinue} aria-label="Continuar para a próxima etapa" className="flex-1 py-3 text-base shadow-lg shadow-orange-500/30">
              Continuar <ArrowRight size={16} />
            </Button>
          )}
        </div>
      </main>
    </>
  )
}
