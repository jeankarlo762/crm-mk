import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Check, Circle, CheckCircle2, KeyRound, ShieldAlert, Trash2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Card, CardTitle } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input } from '../../components/ui/Input'
import * as arenahubApi from '../../api/arenahub.api'
import type { MasterKeyStatus } from '../../api/arenahub.api'
import { cn } from '../../utils/cn'
import { errMsg } from '../../utils/apiError'
import { ArenaHubPage, Callout, LoadingBlock } from './components'

const KEY_REQUIREMENTS = [
  { label: 'Mínimo de 12 caracteres', test: (k: string) => k.length >= 12 },
  { label: 'Uma letra maiúscula', test: (k: string) => /[A-Z]/.test(k) },
  { label: 'Uma letra minúscula', test: (k: string) => /[a-z]/.test(k) },
  { label: 'Um número', test: (k: string) => /[0-9]/.test(k) },
  { label: 'Um símbolo (ex.: !@#$%)', test: (k: string) => /[^A-Za-z0-9]/.test(k) },
]

function SegurancaContent() {
  const [status, setStatus] = useState<MasterKeyStatus | null>(null)
  const [key, setKey] = useState('')
  const [confirmKey, setConfirmKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [removing, setRemoving] = useState(false)

  const load = useCallback(async () => {
    try {
      setStatus(await arenahubApi.getMasterKeyStatus())
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar o status da master key')
      setStatus({ configured: false, updatedAt: null })
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function save() {
    const missing = KEY_REQUIREMENTS.filter((r) => !r.test(key)).map((r) => r.label.toLowerCase())
    if (missing.length) { toast.error(`A senha mestra precisa ter: ${missing.join(', ')}`); return }
    if (key !== confirmKey) { toast.error('As senhas não coincidem'); return }
    setSaving(true)
    try {
      await arenahubApi.setMasterKey(key)
      toast.success('Master key salva')
      setKey('')
      setConfirmKey('')
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar a master key')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    setRemoving(true)
    try {
      await arenahubApi.removeMasterKey()
      toast.success('Master key removida')
      setConfirmRemove(false)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível remover a master key')
    } finally {
      setRemoving(false)
    }
  }

  if (!status) return <LoadingBlock />

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <Callout tone="amber" icon={<ShieldAlert size={18} />}>
        <p className="font-semibold mb-1">Acesso poderoso — use com cuidado</p>
        <p>
          A master key é uma senha única que permite entrar em <strong>qualquer conta</strong> do ArenaHub (informando o e-mail do
          usuário e esta senha no lugar da senha dele). É destinada ao suporte. Todo acesso via master key fica registrado na <strong>auditoria</strong>.
        </p>
      </Callout>

      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <span className={cn('w-10 h-10 rounded-lg flex items-center justify-center shrink-0', status.configured ? 'bg-tone-green-bg text-tone-green-fg' : 'bg-tone-gray-bg text-tone-gray-fg')}>
            <KeyRound size={20} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-fg">{status.configured ? 'Master key configurada' : 'Nenhuma master key configurada'}</p>
            {status.configured && status.updatedAt && (
              <p className="text-xs text-fg-muted">Atualizada em {new Date(status.updatedAt).toLocaleString('pt-BR')}</p>
            )}
          </div>
          {status.configured && (
            <Button variant="ghost" onClick={() => setConfirmRemove(true)}>
              <Trash2 size={15} className="text-tone-red-fg" /> Remover
            </Button>
          )}
        </div>
      </Card>

      <Card>
        <CardTitle>{status.configured ? 'Atualizar master key' : 'Definir master key'}</CardTitle>
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <div>
            <Input
              id="master-key"
              label="Senha mestra"
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Mínimo 12 caracteres, com maiúscula, minúscula, número e símbolo"
              autoComplete="new-password"
            />
            {key && (
              <ul className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
                {KEY_REQUIREMENTS.map((r) => {
                  const ok = r.test(key)
                  return (
                    <li key={r.label} className={cn('inline-flex items-center gap-1 text-xs', ok ? 'text-tone-green-fg' : 'text-fg-muted')}>
                      {ok ? <CheckCircle2 size={12} /> : <Circle size={12} />} {r.label}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <Input
            id="master-key-confirm"
            label="Confirmar senha mestra"
            type="password"
            value={confirmKey}
            onChange={(e) => setConfirmKey(e.target.value)}
            placeholder="Repita a senha"
            autoComplete="new-password"
            error={confirmKey && key !== confirmKey ? 'As senhas não coincidem' : undefined}
          />
          <div>
            <Button type="submit" loading={saving} disabled={!key || !confirmKey}>
              <Check size={15} /> {status.configured ? 'Atualizar master key' : 'Salvar master key'}
            </Button>
          </div>
        </form>
      </Card>

      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        onConfirm={remove}
        title="Remover master key"
        message="Remover a master key? O acesso de suporte por senha mestra deixa de funcionar até uma nova ser definida."
        confirmLabel="Remover"
        loading={removing}
      />
    </div>
  )
}

export default function ArenaHubSegurancaPage() {
  return (
    <ArenaHubPage title="Segurança" subtitle="Senha mestra de acesso de suporte (master key) do ArenaHub">
      <SegurancaContent />
    </ArenaHubPage>
  )
}
