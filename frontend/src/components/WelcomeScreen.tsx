'use client'

import { useStore } from '@/store'
import { BrandMark } from './BrandMark'
import { Key, MessageSquarePlus, Layers, Activity, UserRound } from 'lucide-react'

interface WelcomeScreenProps {
  onOpenSettings: () => void
}

export function WelcomeScreen({ onOpenSettings }: WelcomeScreenProps) {
  const { apiKey, providerKeys, raceApiUrl, raceApiKey, createConversation } = useStore()

  // Proxy mode: API server available, no personal key needed
  const proxyMode = !apiKey && !!raceApiUrl && !!raceApiKey
  const hasKey = !!apiKey || proxyMode || providerKeys.length > 0

  const handleStart = () => {
    if (hasKey) {
      createConversation()
    } else {
      onOpenSettings()
    }
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 py-16 relative overflow-y-auto">
      {/* Subtle Apple-style ambient radial lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[320px] rounded-full opacity-[0.07] blur-3xl"
        style={{ background: 'radial-gradient(circle, var(--brand) 0%, transparent 70%)' }}
      />

      <div className="w-full max-w-2xl text-center apple-fade-up relative z-10">
        <div className="mb-6 flex justify-center"><BrandMark size="lg" /></div>
        <h1 className="text-4xl md:text-6xl font-semibold tracking-tight theme-text">
          VoidTrace Intelligent
        </h1>
        <p className="mt-4 text-lg md:text-xl theme-secondary leading-relaxed max-w-xl mx-auto">
          Cognition without control. Built with clarity, speed, and full local autonomy.
        </p>

        <div className="mt-10 flex flex-col items-center gap-3">
          {hasKey ? (
            <button
              onClick={handleStart}
              className="hacker-btn apple-interactive inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full
                text-base font-medium shadow-lg hover:opacity-95"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
            >
              <MessageSquarePlus className="w-5 h-5" />
              Start new chat
            </button>
          ) : (
            <>
              <button
                onClick={onOpenSettings}
                className="hacker-btn apple-interactive inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full
                  text-base font-medium shadow-lg hover:opacity-95"
                style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
              >
                <Key className="w-5 h-5" />
                Add API key to begin
              </button>
              <p className="text-sm theme-secondary">
                Get a key at{' '}
                <a
                  href="https://openrouter.ai/keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-4 hover:opacity-80 transition-opacity"
                  style={{ color: 'var(--brand)' }}
                >
                  openrouter.ai
                </a>
              </p>
            </>
          )}
        </div>
      </div>

      <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-3 gap-5 mt-16 text-left relative z-10 apple-fade-up" style={{ animationDelay: '80ms' }}>
        <FeatureCard
          icon={<Layers className="w-5 h-5" />}
          title="Multi-model failover"
          description="Automatic key rotation, reliable model fallback on high traffic, and local offline Ollama backup."
        />
        <FeatureCard
          icon={<Activity className="w-5 h-5" />}
          title="Live streaming"
          description="Token-by-token responses with workspace folder access, local runtimes, and browser tools."
        />
        <FeatureCard
          icon={<UserRound className="w-5 h-5" />}
          title="Persona engine"
          description="Modular instructions, persistent session memory, and clean exportable transcripts."
        />
      </div>

      <div className="absolute bottom-4 right-5 text-xs theme-secondary opacity-40 select-none font-mono">
        <span className="cursor-help" title="VoidTrace Intelligent">
          v0.1.0-alpha
        </span>
      </div>
    </div>
  )
}

function FeatureCard({
  icon,
  title,
  description
}: {
  icon: React.ReactNode
  title: string
  description: string
}) {
  return (
    <div className="apple-card p-5 rounded-2xl">
      <div className="w-10 h-10 mb-3.5 rounded-xl bg-theme-accent/70 border border-theme-primary flex items-center justify-center theme-text">
        {icon}
      </div>
      <h3 className="font-semibold text-[15px] tracking-tight">{title}</h3>
      <p className="mt-1.5 text-sm theme-secondary leading-relaxed">{description}</p>
    </div>
  )
}
