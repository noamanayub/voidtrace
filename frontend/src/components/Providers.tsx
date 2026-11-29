'use client'

import { useEffect } from 'react'
import { useStore } from '@/store'
import { startTelemetry } from '@/lib/telemetry'

export function Providers({ children }: { children: React.ReactNode }) {
  const setHydrated = useStore((state) => state.setHydrated)

  useEffect(() => {
    // Mark hydrated only after saved state is applied — a store write before that
    // would persist empty defaults over localStorage (this once wiped saved API keys).
    const markReady = () => setHydrated()
    let unsub = () => {}
    if (useStore.persist.hasHydrated()) markReady()
    else unsub = useStore.persist.onFinishHydration(markReady)
    // Fallback: never leave the UI stuck on the loading screen if the hydration
    // signal never arrives (seen in the Electron build). By now storage is applied,
    // so this writes the correct values, not empty defaults.
    const t = setTimeout(markReady, 800)
    startTelemetry()
    return () => { unsub(); clearTimeout(t) }
  }, [setHydrated])

  return <>{children}</>
}
