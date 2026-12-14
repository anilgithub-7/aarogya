import { Moon, Sun } from 'lucide-react'
import { useUI } from '@/stores/ui'
import { cn } from '@/lib/utils'

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useUI((state) => state.theme)
  const toggleTheme = useUI((state) => state.toggleTheme)
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      className={cn(
        'grid size-9 place-items-center rounded-md text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink',
        className,
      )}
    >
      {theme === 'dark' ? <Sun className="size-[1.1rem]" /> : <Moon className="size-[1.1rem]" />}
    </button>
  )
}
