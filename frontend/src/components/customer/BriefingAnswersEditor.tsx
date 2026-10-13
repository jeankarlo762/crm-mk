import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { saveBriefingAnswers, type OverviewBriefing } from '../../api/onboarding.api'
import { DynamicForm, buildAnswers, buildInitialValues } from '../../pages/BriefingPublic/DynamicForm'
import { mergeSaved } from '../../pages/BriefingPublic/answers'
import { buildSteps } from '../../pages/BriefingPublic/steps'
import {
  categoriesFrom, serverErrorsToIssues, validateField, validateFields, type FormErrors, type ServerErrorItem,
} from '../../pages/BriefingPublic/validation'

export interface BriefingAnswersEditorHandle {
  /** Valida e grava. Resolve true se salvou. */
  save: () => Promise<boolean>
  isDirty: () => boolean
}

interface Props {
  customerId: string
  briefing: OverviewBriefing
}

function scrollToFirstError() {
  // Espera o React pintar os erros antes de rolar.
  setTimeout(() => document.querySelector('[data-briefing-editor] [data-field-error]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
}

/**
 * Edição das respostas de um briefing pela equipe. Usa o mesmo formulário (e as mesmas validações) que o cliente vê
 * no link público; o servidor valida de novo antes de gravar.
 */
export const BriefingAnswersEditor = forwardRef<BriefingAnswersEditorHandle, Props>(function BriefingAnswersEditor({ customerId, briefing }, ref) {
  const fields = briefing.fields
  const initial = useMemo(
    () => mergeSaved(fields, buildInitialValues({ name: briefing.name, fields }), briefing.answers ?? {}),
    [fields, briefing.name, briefing.answers],
  )
  const [values, setValues] = useState<Record<string, unknown>>(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const [serverList, setServerList] = useState<ServerErrorItem[]>([])
  const valuesRef = useRef(values)
  const dirtyRef = useRef(false)

  const steps = useMemo(() => buildSteps(fields), [fields])
  const categories = useMemo(() => categoriesFrom(fields, values), [fields, values])

  function handleChange(fieldId: string, value: unknown) {
    const next = { ...valuesRef.current, [fieldId]: value }
    valuesRef.current = next
    dirtyRef.current = true
    setValues(next)
    if (errors[fieldId]) {
      const field = fields.find((f) => f.id === fieldId)
      const res = field ? validateField(field, value, { categories: categoriesFrom(fields, next) }) : null
      setErrors((prev) => {
        const copy = { ...prev }
        if (res) copy[fieldId] = res
        else delete copy[fieldId]
        return copy
      })
    }
    setServerList((prev) => (prev.some((e) => e.fieldId === fieldId) ? prev.filter((e) => e.fieldId !== fieldId) : prev))
  }

  useImperativeHandle(ref, () => ({
    isDirty: () => dirtyRef.current,
    save: async () => {
      const all = validateFields(fields, valuesRef.current)
      if (Object.keys(all).length > 0) {
        setErrors(all)
        scrollToFirstError()
        toast.error('Corrija os campos destacados antes de salvar')
        return false
      }
      try {
        await saveBriefingAnswers(customerId, briefing.type, buildAnswers({ name: briefing.name, fields }, valuesRef.current) as Record<string, unknown>)
        dirtyRef.current = false
        return true
      } catch (err) {
        const resp = (err as { response?: { status?: number; data?: { message?: string; errors?: ServerErrorItem[] } } })?.response
        const list = resp?.status === 400 && Array.isArray(resp.data?.errors) ? resp.data!.errors! : []
        if (list.length > 0) {
          setServerList(list)
          setErrors(serverErrorsToIssues(list))
          scrollToFirstError()
        }
        toast.error(resp?.data?.message ?? 'Não foi possível salvar o briefing')
        return false
      }
    },
  }), [customerId, briefing.type, briefing.name, fields])

  const labelOf = (id?: string) => fields.find((f) => f.id === id)?.label

  return (
    // O formulário do briefing tem tema claro fixo (é o mesmo do link público), então fica num painel claro.
    <div data-briefing-editor className="rounded-xl border border-border bg-gray-50 text-gray-900 p-4 sm:p-5 flex flex-col gap-6">
      {serverList.length > 0 && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <p className="font-semibold">Não foi possível salvar. Corrija:</p>
          <ul className="mt-1 list-disc pl-5 space-y-0.5">
            {serverList.map((e, i) => <li key={i}>{labelOf(e.fieldId) ? `${labelOf(e.fieldId)}: ` : ''}{e.message}</li>)}
          </ul>
        </div>
      )}
      {steps.map((s) => (
        <section key={s.key}>
          {steps.length > 1 && <h3 className="text-base font-bold text-gray-900 mb-3">{s.title}</h3>}
          <DynamicForm fields={s.fields} values={values} errors={errors} categories={categories} onChange={handleChange} />
        </section>
      ))}
    </div>
  )
})
