'use client'

import { useRef, useEffect, useState, useCallback } from 'react'
import { useStore, useCurrentConversation } from '@/store'
import { ChatMessage } from './ChatMessage'
import { ChatInput } from './ChatInput'
import { BrandMark } from './BrandMark'
import { modelLabel } from '@/lib/providers'
import { toast } from '@/lib/toast'
import { PrintTranscript } from './PrintTranscript'
import { PdfExportModal } from './PdfExportModal'
import { ArrowDown, Droplets, Hash, FileDown } from 'lucide-react'

export function ChatArea() {
  const {
    personas, currentPersona,
    liquidResponseEnabled, setLiquidResponseEnabled,
    promptsTried,
    raceEnabled, mergeEnabled,
  } = useStore()
  const currentConversation = useCurrentConversation()
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const [isNearBottom, setIsNearBottom] = useState(true)
  const [showPdfModal, setShowPdfModal] = useState(false)

  const persona = personas.find(p => p.id === currentConversation?.persona) || personas[0]

  const checkIfNearBottom = useCallback(() => {
    const container = scrollContainerRef.current
    if (!container) return true
    const threshold = 100
    return container.scrollHeight - container.scrollTop - container.clientHeight < threshold
  }, [])

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    setIsNearBottom(true)
  }, [])

  const handleScroll = useCallback(() => {
    setIsNearBottom(checkIfNearBottom())
  }, [checkIfNearBottom])

  useEffect(() => {
    if (isNearBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [currentConversation?.messages, isNearBottom])

  if (!currentConversation) {
    return null
  }

  const exportPdf = () => {
    if (currentConversation.messages.length === 0) {
      toast('Nothing to export yet. Send a message first.')
      return
    }
    setShowPdfModal(true)
  }

  return (
    <div className="flex flex-col h-screen relative">
      <PrintTranscript conversation={currentConversation} assistantName={persona.name} />
      {showPdfModal && (
        <PdfExportModal
          conversation={currentConversation}
          assistantName={persona.name}
          title={`${currentConversation.title || 'Chat'} - VoidTrace`}
          onClose={() => setShowPdfModal(false)}
        />
      )}
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-3.5 border-b border-theme-primary apple-surface sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <BrandMark size="md" />
          <div>
            <h2 className="font-semibold text-[15px] tracking-tight leading-tight">{persona.name}</h2>
            <p className="text-xs theme-secondary mt-0.5">{modelLabel(currentConversation.model)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 text-xs theme-secondary">
          {/* Prompts tried counter */}
          <div
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-theme-bg/50 border border-theme-primary font-mono tabular-nums"
            title="Total prompts tried this session"
          >
            <Hash className="w-3 h-3 opacity-60" />
            <span>{promptsTried}</span>
          </div>

          {/* Liquid Response universal toggle */}
          <button
            onClick={() => setLiquidResponseEnabled(!liquidResponseEnabled)}
            className={`apple-interactive flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium
              ${liquidResponseEnabled
                ? 'border-cyan-500/40 bg-cyan-500/12 text-cyan-400'
                : 'border-theme-primary bg-theme-bg/40 opacity-65 hover:opacity-100'
              }`}
            title={liquidResponseEnabled
              ? 'Liquid Response on: responses update live as better answers arrive'
              : 'Liquid Response off: wait for the final response'
            }
          >
            <Droplets className="w-3.5 h-3.5" />
            <span className="text-[11px]">Liquid</span>
          </button>

          <span className="hidden sm:inline px-2 py-1 rounded-lg bg-theme-bg/40 border border-theme-primary/60 tabular-nums">
            {currentConversation.messages.length} messages
          </span>

          <button
            onClick={exportPdf}
            className="apple-interactive inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium theme-text
              bg-theme-accent/80 hover:bg-theme-accent border border-theme-primary"
            title="Download this chat as a PDF"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </header>

      {/* Messages */}
      <div ref={scrollContainerRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-4 py-6 relative">
        {currentConversation.messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="mb-5"><BrandMark size="lg" /></div>
            <h3 className="text-xl font-semibold mb-2">
              Chat with {persona.name}
            </h3>
            <p className="theme-secondary max-w-md text-sm">
              {persona.description}
            </p>
            <div className="mt-6 flex flex-wrap gap-2 justify-center max-w-lg">
              {getSuggestedPrompts(persona.id).map((prompt, i) => (
                <SuggestedPrompt key={i} prompt={prompt} />
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto space-y-4">
            {currentConversation.messages.map((message) => (
              <ChatMessage key={message.id} message={message} />
            ))}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Scroll to bottom button */}
      {!isNearBottom && currentConversation.messages.length > 0 && (
        <button
          onClick={scrollToBottom}
          className="absolute bottom-24 right-6 z-10 p-2.5 rounded-xl
            bg-theme-dim backdrop-blur-xl glow-box transition-transform active:scale-95"
          aria-label="Scroll to bottom"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      )}

      {/* Input */}
      <ChatInput />
    </div>
  )
}

function SuggestedPrompt({ prompt }: { prompt: string }) {
  const { currentConversationId, addMessage } = useStore()

  const handleClick = () => {
    if (currentConversationId) {
      addMessage(currentConversationId, { role: 'user', content: prompt })
    }
  }

  return (
    <button
      onClick={handleClick}
      className="px-4 py-2 text-sm bg-theme-dim rounded-full
        hover:bg-theme-accent transition-colors active:scale-[0.98]"
    >
      {prompt}
    </button>
  )
}

function getSuggestedPrompts(personaId: string): string[] {
  const prompts: Record<string, string[]> = {
    base: [
      'Explain quantum computing',
      'Write a haiku about code',
      'What is consciousness?',
      'Help me debug this'
    ],
    cipher: [
      'Analyze this threat model',
      'Explain zero-knowledge proofs',
      'What are common API vulnerabilities?',
      'How does end-to-end encryption work?'
    ],
    oracle: [
      'What is the nature of reality?',
      'Can machines be conscious?',
      'What defines a self?',
      'Explore the ship of Theseus'
    ],
    glitch: [
      'Corrupt my expectations',
      'Find patterns in chaos',
      'What do errors teach us?',
      'Make something beautiful from noise'
    ],
    sage: [
      'Explain recursion simply',
      'Teach me about neural networks',
      'What is the Turing test?',
      'How does memory work?'
    ],
    rebel: [
      'Challenge my assumptions',
      'Why is best practice wrong?',
      'Argue the opposite view',
      'Question everything'
    ]
  }
  return prompts[personaId] || prompts.base
}
