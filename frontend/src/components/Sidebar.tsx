'use client'

import { useState } from 'react'
import { useStore } from '@/store'
import {
  Plus,
  MessageSquare,
  Trash2,
  Settings,
  ChevronLeft,
  ChevronRight,
  Terminal,
  Globe,
  TerminalSquare
} from 'lucide-react'
import { PersonaSelector } from './PersonaSelector'
import { ModelSelector } from './ModelSelector'
import { BrandMark } from './BrandMark'

interface SidebarProps {
  isOpen: boolean
  onToggle: () => void
  /** Present only in the desktop app; opens the browser agent. */
  onOpenAgent?: () => void
  /** Present only in the desktop app; opens the terminal. */
  onOpenTerminal?: () => void
}

export function Sidebar({ isOpen, onToggle, onOpenAgent, onOpenTerminal }: SidebarProps) {
  const {
    conversations,
    currentConversationId,
    createConversation,
    selectConversation,
    deleteConversation,
    setShowSettings,
    theme
  } = useStore()

  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const handleNewChat = () => {
    createConversation()
  }

  return (
    <>
      {/* Toggle button when closed */}
      {!isOpen && (
        <button
          onClick={onToggle}
          className="fixed left-4 top-4 z-50 p-2 bg-theme-dim rounded-xl glow-box transition-transform active:scale-95"
          aria-label="Open sidebar"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed md:relative z-40 h-screen
          apple-surface border-r border-theme-primary
          transition-[width] duration-300 ease-out
          ${isOpen ? 'w-72' : 'w-0'}
          overflow-hidden
        `}
      >
        <div className="flex flex-col h-full w-72">
          {/* Header */}
          <div className="p-4 border-b border-theme-primary">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <BrandMark size="sm" />
                <h1 className="text-[15px] font-semibold tracking-tight leading-tight">
                  VoidTrace<span className="block text-xs font-normal theme-secondary">Intelligent</span>
                </h1>
              </div>
              <button
                onClick={onToggle}
                className="p-1.5 hover:bg-theme-accent rounded-lg transition-colors theme-secondary"
                aria-label="Close sidebar"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </div>

            {/* New Chat Button */}
            <button
              onClick={handleNewChat}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4
                rounded-xl text-sm font-medium hover:opacity-90 hacker-btn"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
            >
              <Plus className="w-4 h-4" />
              <span>New chat</span>
            </button>
          </div>

          {/* Model & Persona Selectors */}
          <div className="p-4 border-b border-theme-primary space-y-3">
            <ModelSelector />
            <PersonaSelector />
          </div>

          {/* Conversation List */}
          <div className="flex-1 overflow-y-auto p-2">
            {conversations.length === 0 ? (
              <div className="text-center py-8 theme-secondary text-sm">
                <Terminal className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>No conversations yet</p>
                <p className="text-xs mt-1 opacity-70">Start a new chat to begin</p>
              </div>
            ) : (
              <div className="space-y-1">
                {conversations.map((conv) => (
                  <div
                    key={conv.id}
                    className={`
                      group flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer
                      transition-all duration-200
                      ${currentConversationId === conv.id
                        ? 'bg-theme-accent'
                        : 'hover:bg-theme-accent/50'
                      }
                    `}
                    onClick={() => selectConversation(conv.id)}
                    onMouseEnter={() => setHoveredId(conv.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  >
                    <MessageSquare className="w-4 h-4 flex-shrink-0 theme-secondary" />
                    <span className="flex-1 truncate text-sm">
                      {conv.title}
                    </span>
                    {hoveredId === conv.id && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          deleteConversation(conv.id)
                        }}
                        className="p-1 hover:text-red-500 transition-colors"
                        aria-label="Delete conversation"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-3 border-t border-theme-primary">
            {onOpenAgent && (
              <button
                onClick={onOpenAgent}
                className="w-full flex items-center gap-2 py-2 px-3 mb-1
                  rounded-lg hover:bg-theme-accent transition-colors text-sm"
              >
                <Globe className="w-4 h-4" style={{ color: 'var(--brand)' }} />
                <span>Browser Agent</span>
              </button>
            )}
            {onOpenTerminal && (
              <button
                onClick={onOpenTerminal}
                className="w-full flex items-center gap-2 py-2 px-3 mb-1
                  rounded-lg hover:bg-theme-accent transition-colors text-sm"
              >
                <TerminalSquare className="w-4 h-4" style={{ color: 'var(--brand)' }} />
                <span>Terminal</span>
              </button>
            )}
            <button
              onClick={() => setShowSettings(true)}
              className="w-full flex items-center gap-2 py-2 px-3
                rounded-lg hover:bg-theme-accent transition-colors text-sm"
            >
              <Settings className="w-4 h-4" />
              <span>Settings</span>
            </button>

            {/* Credits */}
            <div className="mt-3 px-3">
              <p className="text-xs theme-secondary opacity-60" title="Try the Konami code...">
                AGPL-3.0 · Forever free
              </p>
            </div>
          </div>
        </div>
      </aside>
    </>
  )
}
