import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { KeyRound, Plus, Pencil } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { ScrollX } from '../../components/ui/ScrollX'
import { Spinner } from '../../components/ui/Spinner'
import * as usersApi from '../../api/users.api'
import { useAuthStore } from '../../store/auth.store'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatPhone } from '../../utils/format'
import { ROLE_LABELS, type Role, type User } from '../../types'

const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as Role[]).map((r) => ({ value: r, label: ROLE_LABELS[r] }))
// Pílula de perfil: Administrador vermelho, Gerente azul, Vendedor cinza.
const ROLE_TONE: Record<Role, string> = {
  ADMIN: 'bg-tone-red-bg text-tone-red-fg',
  MANAGER: 'bg-tone-blue-bg text-tone-blue-fg',
  SELLER: 'bg-tone-gray-bg text-tone-gray-fg',
}
const ROLE_INFO: { role: Role; desc: string }[] = [
  { role: 'ADMIN', desc: 'Tudo, inclusive usuários e funil' },
  { role: 'MANAGER', desc: 'Vê e gerencia todo o comercial' },
  { role: 'SELLER', desc: 'Só os próprios leads, tarefas e clientes' },
]

export default function UsersPage() {
  const me = useAuthStore((s) => s.user)
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)

  // Modal de criar/editar
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<Role>('SELLER')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)

  // Modal de redefinir senha
  const [pwdUser, setPwdUser] = useState<User | null>(null)
  const [newPwd, setNewPwd] = useState('')
  const [savingPwd, setSavingPwd] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setUsers(await usersApi.listUsers())
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar os usuários')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  function openCreate() {
    setEditing(null)
    setName('')
    setEmail('')
    setPhone('')
    setRole('SELLER')
    setPassword('')
    setFormOpen(true)
  }

  function openEdit(u: User) {
    setEditing(u)
    setName(u.name)
    setEmail(u.email)
    setPhone(u.phone ?? '')
    setRole(u.role)
    setFormOpen(true)
  }

  async function save() {
    if (!name.trim()) return
    setSaving(true)
    try {
      if (editing) {
        await usersApi.updateUser(editing.id, { name: name.trim(), phone: phone.trim() || null, role })
        toast.success('Usuário atualizado')
      } else {
        await usersApi.createUser({ name: name.trim(), email: email.trim(), phone: phone.trim() || null, password, role })
        toast.success('Usuário criado')
      }
      setFormOpen(false)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar o usuário')
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(u: User) {
    try {
      await usersApi.updateUser(u.id, { active: !u.active })
      toast.success(u.active ? 'Usuário desativado' : 'Usuário reativado')
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível alterar o status')
    }
  }

  async function savePassword() {
    if (!pwdUser) return
    setSavingPwd(true)
    try {
      await usersApi.resetUserPassword(pwdUser.id, newPwd)
      toast.success('Senha redefinida')
      setPwdUser(null)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível redefinir a senha')
    } finally {
      setSavingPwd(false)
    }
  }

  const canSave = name.trim() && (editing || (email.trim() && password.length >= 8))

  return (
    <>
      <PageHeader
        title="Usuários"
        subtitle="Quem tem acesso ao CRM e com qual perfil"
        action={<Button onClick={openCreate}><Plus size={16} /> Novo usuário</Button>}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-5">
        {ROLE_INFO.map((r) => (
          <div key={r.role} className="flex flex-col gap-2 px-4 py-3.5 rounded-xl bg-surface border border-border shadow-card dark:shadow-none">
            <div className="flex items-center gap-3">
              <span className="text-2xl italic font-extrabold text-fg">{loading ? '—' : users.filter((u) => u.role === r.role).length}</span>
              <span className={cn('px-2.5 py-0.5 rounded-full text-xs italic font-semibold', ROLE_TONE[r.role])}>{ROLE_LABELS[r.role]}</span>
            </div>
            <span className="text-xs text-fg-muted">{r.desc}</span>
          </div>
        ))}
      </div>

      <div className="bg-surface border border-border rounded-xl shadow-card dark:shadow-none overflow-hidden">
        <ScrollX>
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-background">
              <tr className="text-left text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted">
                <th className="px-5 py-3 font-semibold border-b border-border">Nome</th>
                <th className="px-3 py-3 font-semibold border-b border-border">Perfil</th>
                <th className="px-3 py-3 font-semibold border-b border-border">Telefone</th>
                <th className="px-3 py-3 font-semibold border-b border-border">Status</th>
                <th className="px-5 py-3 font-semibold border-b border-border"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center">
                    <Spinner className="text-primary-500 mx-auto" />
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-fg-muted">Nenhum registro encontrado</td>
                </tr>
              ) : (
                users.map((u: User) => (
                  <tr key={u.id} className={cn('hover:bg-surface-hover transition-colors', !u.active && 'opacity-60')}>
                    <td className="px-5 py-3 border-b border-border">
                      <div className="flex items-center gap-3 min-w-[180px]">
                        <Avatar name={u.name} color={u.color} size="md" />
                        <div className="min-w-0">
                          <p className="font-semibold text-fg truncate">{u.name}</p>
                          <p className="text-xs text-fg-muted truncate">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 border-b border-border">
                      <span className={cn('inline-flex px-2.5 py-0.5 rounded-full text-xs italic font-semibold whitespace-nowrap', ROLE_TONE[u.role])}>{ROLE_LABELS[u.role]}</span>
                    </td>
                    <td className="px-3 py-3 border-b border-border text-fg-muted whitespace-nowrap">{u.phone ? formatPhone(u.phone) : '—'}</td>
                    <td className="px-3 py-3 border-b border-border">
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-fg">
                        <span className={cn('w-2 h-2 rounded-full', u.active ? 'bg-tone-green-solid' : 'bg-tone-gray-solid')} />
                        {u.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-5 py-2 border-b border-border">
                      <div className="flex justify-end items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => openEdit(u)}>
                          <Pencil size={14} /> Editar
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => { setPwdUser(u); setNewPwd('') }}>
                          <KeyRound size={14} /> Redefinir senha
                        </Button>
                        {u.id !== me?.id && (
                          <Button size="sm" variant="ghost" onClick={() => toggleActive(u)}>{u.active ? 'Desativar' : 'Reativar'}</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollX>
      </div>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar usuário' : 'Novo usuário'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</Button>
            <Button onClick={save} loading={saving} disabled={!canSave}>{editing ? 'Salvar' : 'Criar usuário'}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Input label="Nome *" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <Input label="E-mail *" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!!editing} autoComplete="off" />
          <Input label="Telefone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Select
            label="Perfil"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            disabled={editing?.id === me?.id}
            options={ROLE_OPTIONS}
          />
          {!editing && (
            <Input label="Senha inicial * (mín. 8 caracteres, letras e números)" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          )}
        </div>
      </Modal>

      <Modal
        open={!!pwdUser}
        onClose={() => setPwdUser(null)}
        title="Redefinir senha"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPwdUser(null)} disabled={savingPwd}>Cancelar</Button>
            <Button onClick={savePassword} loading={savingPwd} disabled={newPwd.length < 8}>Redefinir</Button>
          </>
        }
      >
        <p className="text-sm text-fg-muted mb-4">
          Defina uma nova senha para <strong className="text-fg">{pwdUser?.name}</strong>. Ele será desconectado de todas as sessões.
        </p>
        <Input label="Nova senha (mín. 8 caracteres, letras e números)" type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} autoComplete="new-password" />
      </Modal>
    </>
  )
}
