'use client'

import { createContext, useContext, useState, useCallback, ReactNode } from 'react'

interface OnboardingGateState {
  provinceSelectorDone: boolean
  tourDone: boolean
  installPromptDone: boolean
  setProvinceSelectorDone: (done: boolean) => void
  setTourDone: (done: boolean) => void
  setInstallPromptDone: (done: boolean) => void
}

const OnboardingGateContext = createContext<OnboardingGateState | null>(null)

export function OnboardingGateProvider({ children }: { children: ReactNode }) {
  const [provinceSelectorDone, setProvinceSelectorDoneState] = useState(true)
  const [tourDone, setTourDoneState] = useState(true)
  const [installPromptDone, setInstallPromptDoneState] = useState(true)

  const setProvinceSelectorDone = useCallback((done: boolean) => setProvinceSelectorDoneState(done), [])
  const setTourDone = useCallback((done: boolean) => setTourDoneState(done), [])
  const setInstallPromptDone = useCallback((done: boolean) => setInstallPromptDoneState(done), [])

  return (
    <OnboardingGateContext.Provider
      value={{
        provinceSelectorDone,
        tourDone,
        installPromptDone,
        setProvinceSelectorDone,
        setTourDone,
        setInstallPromptDone,
      }}
    >
      {children}
    </OnboardingGateContext.Provider>
  )
}

export function useOnboardingGate() {
  const ctx = useContext(OnboardingGateContext)
  if (!ctx) {
    // Fuera del provider (no debería pasar, layout.tsx lo monta en la raíz):
    // se devuelve todo "done" para no bloquear nada por error de montaje.
    return {
      provinceSelectorDone: true,
      tourDone: true,
      installPromptDone: true,
      setProvinceSelectorDone: () => {},
      setTourDone: () => {},
      setInstallPromptDone: () => {},
    }
  }
  return ctx
}
