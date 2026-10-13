import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { ColorField } from '../../components/ColorField'
import { GoogleCalendarCard } from '../../components/GoogleCalendarCard'
import * as authApi from '../../api/auth.api'
import { useAuthStore } from '../../store/auth.store'
import { errMsg } from '../../utils/apiError'
import { ROLE_LABELS } from '../../types'

export default function AccountPage() {
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [color, setColor] = useState('#f97316')
  const [savingProfile, setSavingProfile] = useState(false)

  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [savingPwd, setSavingPwd] = useState(false)

  useEffect(() => {
    authApi.getMe().then((me) => {
      setName(me.name)
      setPhone(me.phone ?? '')
      setEmail(me.email)
      if (me.color) setColor(me.color)
    }).catch(() => undefined)
  }, [])

  async function saveProfile() {
    if (!name.trim()) return
    setSavingProfile(true)
    try {
      const me = await authApi.updateMe({ name: name.trim(), phone: phone.trim() || null, color })
      setUser(me)
      toast.success('Perfil atualizado')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar')
    } finally {
      setSavingProfile(false)
    }
  }

  async function savePassword() {
    if (next !== confirm) {
      toast.error('A confirmação não confere com a nova senha')
      return
    }
    setSavingPwd(true)
    try {
      await authApi.changePassword(current, next)
      toast.success('Senha alterada')
      setCurrent('')
      setNext('')
      setConfirm('')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível alterar a senha')
    } finally {
      setSavingPwd(false)
    }
  }

  return (
    <>
      <div className="max-w-[960px] mx-auto flex flex-col gap-5">
        <header className="flex flex-wrap items-center gap-[18px] p-6 rounded-xl bg-surface border border-border shadow-card dark:shadow-none">
          <Avatar name={name || user?.name || '?'} color={color} size="lg" />
          <div className="flex flex-col gap-1 min-w-0">
            <h1 className="text-2xl sm:text-[26px] leading-tight font-extrabold text-fg">Minha conta</h1>
            {user && (
              <p className="text-sm text-fg-muted break-words">
                {[name || user.name, ROLE_LABELS[user.role], email].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </header>

        <Card className="flex flex-col gap-4">
          <h2 className="text-base font-bold text-fg">Dados pessoais</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="E-mail" value={email} disabled />
            <Input label="Telefone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <ColorField label="Minha cor no calendário" value={color} onChange={setColor} />
          <div className="flex justify-end">
            <Button onClick={saveProfile} loading={savingProfile} disabled={!name.trim()}>Salvar</Button>
          </div>
        </Card>

        <GoogleCalendarCard />

        <Card className="flex flex-col gap-4">
          <h2 className="text-base font-bold text-fg">Alterar senha</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <Input label="Senha atual" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
            <Input label="Nova senha" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
            <Input label="Confirmar nova senha" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
          </div>
          <p className="text-[12.5px] text-fg-muted">Mínimo de 8 caracteres, com letras e números.</p>
          <div className="flex justify-end">
            <Button variant="secondary" onClick={savePassword} loading={savingPwd} disabled={!current || next.length < 8 || !confirm}>
              Alterar senha
            </Button>
          </div>
        </Card>
      </div>
    </>
  )
}
