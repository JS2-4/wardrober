"use client"

import { createContext, useContext, useEffect } from "react"
import { storedSetting, useHydrated } from "./storedSetting"

type ThemeContextValue = {
  darkMode: boolean
  toggleDarkMode: () => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

// Dark unless LIGHT MODE is switched on in SETTINGS, kept in this browser
// (contexts/storedSetting.ts). Stored as "darkMode", as it always was: only a
// browser that chose light ("false") stays light.
const useStoredDarkMode = storedSetting<boolean>("darkMode", true, (stored) => stored !== "false")

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [darkMode, setDarkMode] = useStoredDarkMode()
  const hydrated = useHydrated()

  // The script in app/layout.tsx puts the stored theme on the page before
  // first paint; from then on the page follows the setting, from this tab or
  // another. Not while hydrating, when React only has the server's default:
  // writing that would undo the script for a moment.
  useEffect(() => {
    if (hydrated) document.documentElement.classList.toggle("dark", darkMode)
  }, [darkMode, hydrated])

  return (
    <ThemeContext.Provider value={{ darkMode, toggleDarkMode: () => setDarkMode(!darkMode) }}>
      {children}
    </ThemeContext.Provider>
  )
}

function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider")
  }
  return context
}

export { ThemeProvider, useTheme }
