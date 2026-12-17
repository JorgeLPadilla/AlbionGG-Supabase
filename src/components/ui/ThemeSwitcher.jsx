import { useRef, useState, useEffect } from 'react'
import { Palette } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'

const THEMES = [
  { id: 'dark',   label: 'Dorado',  glow: '#ffcc44' },
  { id: 'purple', label: 'Morado',  glow: '#cc77ff' },
  { id: 'blue',   label: 'Azul',    glow: '#5599ff' },
  { id: 'orange', label: 'Naranja', glow: '#ff9933' },
  { id: 'white',  label: 'Blanco',  glow: '#ffffff' },
  { id: 'rgb',    label: 'RGB',     glow: null       },
]

export function ThemeSwitcher({ direction = 'up', variant = 'icon' }) {
  const { theme, setTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const currentTheme = THEMES.find(t => t.id === theme)

  const trigger = variant === 'row' ? (
    <button
      onClick={() => setOpen((o) => !o)}
      className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
    >
      <Palette className="h-4 w-4 shrink-0" />
      <span className="flex-1 text-left">Tema</span>
      {currentTheme && (
        <span
          className="w-3 h-3 rounded-full shrink-0"
          style={currentTheme.id === 'rgb' ? {
            background: 'conic-gradient(from 0deg, #ff0040, #ff8c00, #ffe600, #00ff80, #00cfff, #7b68ee, #ff0040)',
          } : {
            background: '#000',
            boxShadow: `0 0 5px 2px ${currentTheme.glow}99, 0 0 1px 0px ${currentTheme.glow}`,
            border: `1px solid ${currentTheme.glow}55`,
          }}
        />
      )}
    </button>
  ) : (
    <button
      onClick={() => setOpen((o) => !o)}
      title="Cambiar tema"
      className="flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
    >
      <Palette className="h-4 w-4" />
    </button>
  )

  return (
    <div ref={ref} className="relative">
      {trigger}

      {open && (
        <div
          className={`absolute right-0 z-[200] bg-card border border-border rounded-lg p-1.5 shadow-xl flex flex-col gap-0.5 min-w-[130px] ${
            direction === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          {THEMES.map((t) => (
            <button
              key={t.id}
              onClick={() => { setTheme(t.id); setOpen(false) }}
              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm transition-colors w-full text-left ${
                theme === t.id
                  ? 'bg-primary/15 text-primary font-medium'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              <span
                className="w-3.5 h-3.5 rounded-full shrink-0"
                style={t.id === 'rgb' ? {
                  background: 'conic-gradient(from 0deg, #ff0040, #ff8c00, #ffe600, #00ff80, #00cfff, #7b68ee, #ff0040)',
                  border: '1px solid transparent',
                } : {
                  background: '#000',
                  boxShadow: `0 0 5px 2px ${t.glow}99, 0 0 1px 0px ${t.glow}`,
                  border: `1px solid ${t.glow}55`,
                }}
              />
              {t.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
