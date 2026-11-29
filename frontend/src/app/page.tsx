'use client'

import { useEffect, useState } from 'react'
import { Sidebar } from '@/components/Sidebar'
import { ChatArea } from '@/components/ChatArea'
import { SettingsModal } from '@/components/SettingsModal'
import { WelcomeScreen } from '@/components/WelcomeScreen'
import { AgentPanel, getBridge } from '@/components/AgentPanel'
import { TerminalPanel, getTerminal } from '@/components/TerminalPanel'
import { useStore, useCurrentConversation } from '@/store'
import { useEasterEggs } from '@/hooks/useEasterEggs'
import { useApiAutoDetect } from '@/hooks/useApiAutoDetect'

export default function Home() {
  const {
    theme,
    showSettings,
    setShowSettings,
    apiKey,
    providerKeys,
    raceApiUrl,
    raceApiKey,
    isHydrated
  } = useStore()
  const currentConversation = useCurrentConversation()

  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [showAgent, setShowAgent] = useState(false)
  const [showTerminal, setShowTerminal] = useState(false)
  // Desktop-only: these bridges exist only in the Electron build. Check after mount.
  const [isDesktop, setIsDesktop] = useState(false)
  useEffect(() => { setIsDesktop(!!getBridge() || !!getTerminal()) }, [])

  // Initialize easter eggs
  useEasterEggs()

  // Auto-detect self-hosted API server at same origin
  useApiAutoDetect()

  // Proxy mode: API server available but no personal OpenRouter key
  const proxyMode = !apiKey && !!raceApiUrl && !!raceApiKey

  // Sync theme class to <html> so CSS variables (scrollbar colours, etc.)
  // cascade to elements outside <main>
  useEffect(() => {
    const root = document.documentElement
    root.classList.remove('theme-matrix', 'theme-hacker', 'theme-glyph', 'theme-minimal')
    root.classList.add(`theme-${theme}`)
  }, [theme])

  // Don't render until hydrated to prevent mismatch
  if (!isHydrated) {
    return (
      <div className={`theme-${theme} theme-bg min-h-screen flex items-center justify-center`}>
        <div className="theme-secondary text-sm">
          <span className="loading-dots">Loading</span>
        </div>
      </div>
    )
  }

  return (
    <main className={`theme-${theme} theme-bg theme-text min-h-screen flex relative overflow-hidden`}>
      {/* Sidebar */}
      <Sidebar
        isOpen={sidebarOpen}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
        onOpenAgent={isDesktop ? () => setShowAgent(true) : undefined}
        onOpenTerminal={isDesktop ? () => setShowTerminal(true) : undefined}
      />

      {/* Main content */}
      <div className={`flex-1 flex flex-col transition-all duration-300 ${sidebarOpen ? 'ml-0' : 'ml-0'}`}>
        {(!apiKey && !proxyMode && providerKeys.length === 0) || !currentConversation ? (
          <WelcomeScreen onOpenSettings={() => setShowSettings(true)} />
        ) : (
          <ChatArea />
        )}
      </div>

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal onClose={() => setShowSettings(false)} />
      )}

      {/* Browser Agent + Terminal (desktop only) */}
      {showAgent && <AgentPanel onClose={() => setShowAgent(false)} />}
      {showTerminal && <TerminalPanel onClose={() => setShowTerminal(false)} />}
    </main>
  )
}
