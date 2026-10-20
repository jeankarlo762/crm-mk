import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import toast from 'react-hot-toast'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import * as arenahubApi from '../../../api/arenahub.api'
import type { Tenant } from '../../../api/arenahub.api'
import { DEFAULT_MODULES_CONFIG, parseModulesConfig, serializeModulesConfig, type ModulesConfig } from '../../../config/arenahub-modules'
import { errMsg } from '../../../utils/apiError'
import { MoneyInput, SectionLabel } from '../components'
import { hoursFromNowIso } from '../utils'
import { ModulePicker } from './ModulePicker'
import { TempAccessCreate, TempAccessEdit } from './TempAccessField'

// adminName/adminEmail/adminPassword são opcionais — toda arena já ganha um
// usuário de suporte MK automático. Só exige os três juntos se algum for preenchido.
const createSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da arena'),
  email: z.string().trim().email('E-mail inválido'),
  phone: z.string().optional(),
  mrrValue: z.number().min(0, 'Valor inválido'),
  setupFee: z.number().min(0, 'Valor inválido'),
  adminName: z.string().optional(),
  adminEmail: z.string().email('E-mail do admin inválido').optional().or(z.literal('')),
  adminPassword: z.string().optional(),
}).refine((d) => {
  const filled = [d.adminName, d.adminEmail, d.adminPassword].filter((v) => v && v.trim() !== '')
  return filled.length === 0 || filled.length === 3
}, { message: 'Preencha nome, e-mail e senha do admin, ou deixe os três em branco', path: ['adminEmail'] })
  .refine((d) => !d.adminPassword || d.adminPassword.length >= 6, { message: 'Mínimo de 6 caracteres', path: ['adminPassword'] })
type CreateForm = z.infer<typeof createSchema>

const CREATE_DEFAULTS: CreateForm = { name: '', email: '', phone: '', mrrValue: 0, setupFee: 0, adminName: '', adminEmail: '', adminPassword: '' }

export function CreateArenaModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [modules, setModules] = useState<ModulesConfig>(DEFAULT_MODULES_CONFIG)
  const [temporary, setTemporary] = useState(false)
  const [expiryHours, setExpiryHours] = useState(24)
  const { register, handleSubmit, reset, control, formState: { errors, isSubmitting } } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: CREATE_DEFAULTS,
  })

  function close() {
    reset(CREATE_DEFAULTS)
    setModules(DEFAULT_MODULES_CONFIG)
    setTemporary(false)
    setExpiryHours(24)
    onClose()
  }

  async function onSubmit(data: CreateForm) {
    const hasAdmin = !!(data.adminName?.trim() && data.adminEmail?.trim() && data.adminPassword?.trim())
    try {
      const result = await arenahubApi.createTenant({
        name: data.name.trim(),
        email: data.email.trim(),
        phone: data.phone?.trim() || undefined,
        mrrValue: data.mrrValue,
        setupFee: data.setupFee,
        adminName: hasAdmin ? data.adminName!.trim() : undefined,
        adminEmail: hasAdmin ? data.adminEmail!.trim() : undefined,
        adminPassword: hasAdmin ? data.adminPassword : undefined,
        modulesConfig: serializeModulesConfig(modules),
        expiresAt: temporary ? hoursFromNowIso(expiryHours) : null,
      })
      toast.success(result.reactivated ? 'Arena reativada com os novos dados' : 'Arena criada — o usuário de suporte MK já está ativo')
      close()
      onCreated()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível criar a arena')
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Nova arena"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={close}>Cancelar</Button>
          <Button onClick={handleSubmit(onSubmit)} loading={isSubmitting}>Criar arena</Button>
        </>
      }
    >
      <form className="flex flex-col gap-5" onSubmit={handleSubmit(onSubmit)}>
        <div>
          <SectionLabel>Dados da arena</SectionLabel>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Input id="arena-name" label="Nome da arena" placeholder="Arena XYZ" error={errors.name?.message} {...register('name')} />
            </div>
            <Input id="arena-email" label="E-mail da arena" type="email" placeholder="arena@email.com" error={errors.email?.message} {...register('email')} />
            <Input id="arena-phone" label="Telefone (opcional)" placeholder="(11) 99999-9999" {...register('phone')} />
            <Controller control={control} name="mrrValue" render={({ field }) => (
              <MoneyInput id="arena-mrr" label="Mensalidade" value={field.value} onChange={field.onChange} error={errors.mrrValue?.message} />
            )} />
            <Controller control={control} name="setupFee" render={({ field }) => (
              <MoneyInput id="arena-setup" label="Valor de implantação" value={field.value} onChange={field.onChange} error={errors.setupFee?.message} />
            )} />
          </div>
        </div>

        <div className="border-t border-border pt-4">
          <ModulePicker value={modules} onChange={setModules} />
        </div>

        <div className="border-t border-border pt-4">
          <SectionLabel className="mb-1">Admin da arena (opcional)</SectionLabel>
          <p className="text-xs text-fg-muted mb-3">
            Um usuário de suporte MK já é criado automaticamente para toda arena. Preencha só se quiser criar agora também o login do cliente.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Input id="arena-admin-name" label="Nome do administrador" placeholder="João Silva" error={errors.adminName?.message} {...register('adminName')} />
            </div>
            <Input id="arena-admin-email" label="E-mail de login" type="email" placeholder="admin@arena.com" autoComplete="off" error={errors.adminEmail?.message} {...register('adminEmail')} />
            <Input id="arena-admin-password" label="Senha de login" type="password" placeholder="••••••" autoComplete="new-password" error={errors.adminPassword?.message} {...register('adminPassword')} />
          </div>
        </div>

        <div className="border-t border-border pt-4">
          <TempAccessCreate enabled={temporary} hours={expiryHours} onEnabled={setTemporary} onHours={setExpiryHours} />
        </div>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  )
}

const editSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da arena'),
  phone: z.string().optional(),
  mrrValue: z.number().min(0, 'Valor inválido'),
  setupFee: z.number().min(0, 'Valor inválido'),
})
type EditForm = z.infer<typeof editSchema>

export function EditArenaModal({ tenant, onClose, onSaved }: { tenant: Tenant | null; onClose: () => void; onSaved: (t: Tenant) => void }) {
  const [modules, setModules] = useState<ModulesConfig>(DEFAULT_MODULES_CONFIG)
  const [expiresAt, setExpiresAt] = useState<string | null | undefined>(undefined)
  const { register, handleSubmit, reset, control, formState: { errors, isSubmitting } } = useForm<EditForm>({ resolver: zodResolver(editSchema) })

  useEffect(() => {
    if (!tenant) return
    reset({ name: tenant.name, phone: tenant.phone ?? '', mrrValue: tenant.mrrValue, setupFee: tenant.setupFee })
    setModules(parseModulesConfig(tenant.modulesConfig))
    setExpiresAt(undefined)
  }, [tenant, reset])

  async function onSubmit(data: EditForm) {
    if (!tenant) return
    try {
      const updated = await arenahubApi.updateTenant(tenant.id, {
        name: data.name.trim(),
        phone: data.phone?.trim() ?? '',
        mrrValue: data.mrrValue,
        setupFee: data.setupFee,
        modulesConfig: serializeModulesConfig(modules),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
      })
      toast.success('Arena atualizada')
      onSaved(updated)
      onClose()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar a arena')
    }
  }

  return (
    <Modal
      open={!!tenant}
      onClose={onClose}
      title={`Editar arena — ${tenant?.name ?? ''}`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSubmit(onSubmit)} loading={isSubmitting}>Salvar</Button>
        </>
      }
    >
      <form className="flex flex-col gap-5" onSubmit={handleSubmit(onSubmit)}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Input id="edit-arena-name" label="Nome da arena" error={errors.name?.message} {...register('name')} />
          </div>
          <div className="sm:col-span-2">
            <Input id="edit-arena-phone" label="Telefone" placeholder="(11) 99999-9999" {...register('phone')} />
          </div>
          <Controller control={control} name="mrrValue" render={({ field }) => (
            <MoneyInput id="edit-arena-mrr" label="Mensalidade" value={field.value ?? 0} onChange={field.onChange} error={errors.mrrValue?.message} />
          )} />
          <Controller control={control} name="setupFee" render={({ field }) => (
            <MoneyInput id="edit-arena-setup" label="Valor de implantação" value={field.value ?? 0} onChange={field.onChange} error={errors.setupFee?.message} />
          )} />
        </div>
        <p className="text-xs text-fg-muted -mt-2">O e-mail da arena não pode ser alterado por aqui.</p>

        <div className="border-t border-border pt-4">
          <ModulePicker value={modules} onChange={setModules} />
        </div>

        <div className="border-t border-border pt-4">
          <TempAccessEdit current={tenant?.trialExpiresAt ?? null} value={expiresAt} onChange={setExpiresAt} />
        </div>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  )
}
