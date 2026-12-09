import { Sun, Moon } from 'lucide-react'
import { cn } from '../../utils/cn'
import { useUIStore } from '../../store/ui.store'

// Botão único: clique alterna claro/escuro. (`onDark` ficou sem efeito: no Pulso o menu usa a mesma superfície dos cartões.)
export function ThemeToggle(_props: { onDark?: boolean; menuPlacement?: string } = {}) {
  const { darkMode, toggleDarkMode } = useUIStore()
  return (
    <button
      type="button"
      onClick={toggleDarkMode}
      aria-label="Alternar tema"
      title={darkMode ? 'Mudar para claro' : 'Mudar para escuro'}
      className={cn('w-9 h-9 inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-hover transition-colors')}
    >
      {darkMode ? <Moon size={18} /> : <Sun size={18} />}
    </button>
  )
}
