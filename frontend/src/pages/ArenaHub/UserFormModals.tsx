import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import toast from 'react-hot-toast'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import * as arenahubApi from '../../api/arenahub.api'
import type { TenantUser } from '../../api/arenahub.api'
import { errMsg } from '../../utils/apiError'

const ROLE_OPTIONS = [
  { value: 'OPERATOR', label: 'Operador' },
  { value: 'ADMIN', label: 'Admin' },
]

const createSchema = z.object({
  tenantId: z.string().min(1, 'Selecione a arena'),
  name: z.string().trim().min(1, 'Informe o nome'),
  email: z.string().trim().email('E-mail inválido'),
  password: z.string().min(6, 'Mínimo de 6 caracteres'),
  role: z.enum(['ADMIN', 'OPERATOR']),
})
type CreateForm = z.infer<typeof createSchema>

/**
 * Novo usuário numa arena do ArenaHub. Com `fixedTenant`, a arena já vem
 * definida (detalhe da arena); sem ele, o usuário escolhe na lista `tenants`.
 */
export function CreateArenaUserModal({ open, onClose, onCreated, tenants, fixedTenant }: {
  open: boolean
  onClose: () => void
  onCreated: () => void
  tenants?: { id: string; name: string }[]
  fixedTenant?: { id: string; name: string }
}) {
  const defaults: CreateForm = { tenantId: fixedTenant?.id ?? '', name: '', email: '', password: '', role: 'OPERATOR' }
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CreateForm>({ resolver: zodResolver(createSchema), defaultValues: defaults })

  useEffect(() => {
    if (open) reset({ tenantId: fixedTenant?.id ?? '', name: '', email: '', password: '', role: 'OPERATOR' })
  }, [open, fixedTenant?.id, reset])

  async function onSubmit(data: CreateForm) {
    try {
      await arenahubApi.createTenantUser(data.tenantId, { name: data.name.trim(), email: data.email.trim(), password: data.password, role: data.role })
      toast.success('Usuário criado — o login já está ativo')
      onClose()
      onCreated()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível criar o usuário')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={fixedTenant ? `Novo usuário — ${fixedTenant.name}` : 'Novo usuário'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSubmit(onSubmit)} loading={isSubmitting}>Criar usuário</Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)}>
        {!fixedTenant && (
          <Select
            id="arena-user-tenant"
            label="Arena"
            placeholder="Selecione..."
            options={(tenants ?? []).map((t) => ({ value: t.id, label: t.name }))}
            error={errors.tenantId?.message}
            {...register('tenantId')}
          />
        )}
        <Input id="arena-user-name" label="Nome" placeholder="Maria Silva" error={errors.name?.message} {...register('name')} />
        <Input id="arena-user-email" label="E-mail de login" type="email" placeholder="usuario@arena.com" autoComplete="off" error={errors.email?.message} {...register('email')} />
        <Input id="arena-user-password" label="Senha de login" type="password" placeholder="••••••" autoComplete="new-password" error={errors.password?.message} {...register('password')} />
        <Select id="arena-user-role" label="Função" options={ROLE_OPTIONS} {...register('role')} />
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  )
}

const editSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome'),
  role: z.enum(['ADMIN', 'OPERATOR']),
  password: z.string().optional().refine((v) => !v || v.length >= 6, 'Mínimo de 6 caracteres'),
})
type EditForm = z.infer<typeof editSchema>

export function EditArenaUserModal({ user, tenantName, onClose, onSaved }: {
  user: TenantUser | null
  tenantName?: string
  onClose: () => void
  onSaved: () => void
}) {
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<EditForm>({ resolver: zodResolver(editSchema) })

  useEffect(() => {
    if (user) reset({ name: user.name, role: user.role, password: '' })
  }, [user, reset])

  async function onSubmit(data: EditForm) {
    if (!user) return
    try {
      await arenahubApi.updateUser(user.id, { name: data.name.trim(), role: data.role, ...(data.password ? { password: data.password } : {}) })
      toast.success('Usuário atualizado')
      onClose()
      onSaved()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível atualizar o usuário')
    }
  }

  return (
    <Modal
      open={!!user}
      onClose={onClose}
      title={`Editar usuário — ${user?.name ?? ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSubmit(onSubmit)} loading={isSubmitting}>Salvar</Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)}>
        <p className="text-xs text-fg-muted">
          {tenantName && <>Arena: <strong className="text-fg">{tenantName}</strong> · </>}{user?.email}
        </p>
        <Input id="edit-arena-user-name" label="Nome" error={errors.name?.message} {...register('name')} />
        <Select id="edit-arena-user-role" label="Função" options={ROLE_OPTIONS} {...register('role')} />
        <Input
          id="edit-arena-user-password"
          label="Nova senha (opcional)"
          type="password"
          placeholder="Deixe em branco para manter"
          autoComplete="new-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  )
}
