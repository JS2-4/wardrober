"use client"

import { createContext, useContext, useEffect } from "react"
import { IPHONE_APP } from "@/app/address"
import { LAUNCH_PICTURE_GONE } from "@/components/SplashScreen"
import { storedSetting, useHydrated } from "./storedSetting"

type ThemeContextValue = {
  darkMode: boolean
  toggleDarkMode: () => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

// Light unless DARK MODE is switched on in SETTINGS, kept in this browser
// (contexts/storedSetting.ts). Stored as "darkMode", as it always was: a
// browser that switched to dark ("true") stays dark, and one that never
// chose is light.
const useStoredDarkMode = storedSetting<boolean>("darkMode", false, (stored) => stored === "true")

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [darkMode, setDarkMode] = useStoredDarkMode()
  const hydrated = useHydrated()

  // The script in app/layout.tsx puts the stored theme on the page before
  // first paint; from then on the page follows the setting, from this tab or
  // another. Not while hydrating, when React only has the server's default:
  // writing that would undo the script for a moment.
  useEffect(() => {
    if (!hydrated) return
    document.documentElement.classList.toggle("dark", darkMode)
    // In the iPhone app, the time and battery over it too, or they'd go by the
    // phone's own dark mode: black on black, or white on white.
    if (IPHONE_APP) {
      import("@capacitor/core")
        .then(({ SystemBars, SystemBarsStyle }) => SystemBars.setStyle({ style: darkMode ? SystemBarsStyle.Dark : SystemBarsStyle.Light }))
        .catch(console.error)
        // That's also what takes the launch picture off the page
        // (WardroberViewController in ios/App/App/CapacitorView.swift).
        .then(() => window.dispatchEvent(new Event(LAUNCH_PICTURE_GONE)))
    }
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
