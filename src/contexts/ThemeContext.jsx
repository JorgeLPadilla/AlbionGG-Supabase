import { createContext, useContext, useEffect, useState } from 'react'

const VALID_THEMES = ['dark', 'purple', 'blue', 'orange', 'white', 'rgb']

const ThemeContext = createContext({ theme: 'dark', setTheme: () => {} })

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    const saved = localStorage.getItem('albion-theme')
    return VALID_THEMES.includes(saved) ? saved : 'dark'
  })

  const setTheme = (t) => {
    setThemeState(t)
    localStorage.setItem('albion-theme', t)
  }

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export const useTheme = () => useContext(ThemeContext)
