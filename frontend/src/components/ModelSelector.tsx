'use client'

import { useState, useEffect } from 'react'
import { useStore } from '@/store'
import { ChevronDown, Sparkles, Check, KeyRound, HardDrive } from 'lucide-react'
import { getOllamaBridge } from '@/lib/chat-tools'
import {
  getProvider,
  poolModelId,
  parseDirectModel,
  parsePoolModel,
  normalizeModelKey,
  modelLabel,
  isSupportedChatModel,
  OFFLINE_MODEL,
} from '@/lib/providers'

interface ModelInfo {
  id: string
  name: string
  provider: string
  description: string
  context: string
}

const MODELS: ModelInfo[] = [
  // ── Google (top) ──
  {
    id: 'google/gemini-3-pro-preview',
    name: 'Gemini 3 Pro',
    provider: 'Google',
    description: 'Frontier multimodal reasoning',
    context: '1M'
  },
  {
    id: 'google/gemini-3-flash-preview',
    name: 'Gemini 3 Flash',
    provider: 'Google',
    description: 'Fast agentic model',
    context: '1M'
  },
  {
    id: 'google/gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    provider: 'Google',
    description: 'Strong reasoning + coding',
    context: '1M'
  },
  {
    id: 'google/gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'Google',
    description: 'Fast and efficient',
    context: '1M'
  },
  // ── StepFun ──
  {
    id: 'stepfun/step-3.5-flash',
    name: 'Step 3.5 Flash',
    provider: 'StepFun',
    description: 'Fast open MoE, 196B/11B active',
    context: '256K'
  },
  // ── xAI ──
  {
    id: 'x-ai/grok-4',
    name: 'Grok 4',
    provider: 'xAI',
    description: 'Frontier reasoning, 256K context',
    context: '256K'
  },
  {
    id: 'x-ai/grok-code-fast-1',
    name: 'Grok Code Fast',
    provider: 'xAI',
    description: 'Fast coding model',
    context: '128K'
  },
  {
    id: 'x-ai/grok-4-fast',
    name: 'Grok 4 Fast',
    provider: 'xAI',
    description: 'Balanced speed and reasoning',
    context: '128K'
  },
  {
    id: 'x-ai/grok-4.1-fast',
    name: 'Grok 4.1 Fast',
    provider: 'xAI',
    description: 'Fast reasoning, 2M context',
    context: '2M'
  },
  // ── Anthropic ──
  {
    id: 'anthropic/claude-3.5-sonnet',
    name: 'Claude 3.5 Sonnet',
    provider: 'Anthropic',
    description: 'Reliable workhorse',
    context: '200K'
  },
  {
    id: 'anthropic/claude-opus-4.6',
    name: 'Claude Opus 4.6',
    provider: 'Anthropic',
    description: 'Latest flagship model',
    context: '200K'
  },
  {
    id: 'anthropic/claude-sonnet-4.6',
    name: 'Claude Sonnet 4.6',
    provider: 'Anthropic',
    description: 'Best balance of speed + quality',
    context: '200K'
  },
  {
    id: 'anthropic/claude-sonnet-4',
    name: 'Claude Sonnet 4',
    provider: 'Anthropic',
    description: 'Strong and reliable',
    context: '200K'
  },
  {
    id: 'anthropic/claude-opus-4',
    name: 'Claude Opus 4',
    provider: 'Anthropic',
    description: 'Previous flagship',
    context: '200K'
  },
  // ── OpenAI ──
  {
    id: 'openai/gpt-5.3-chat',
    name: 'GPT-5.3 Chat',
    provider: 'OpenAI',
    description: 'Latest non-reasoning flagship',
    context: '128K'
  },
  {
    id: 'openai/gpt-5.2',
    name: 'GPT-5.2',
    provider: 'OpenAI',
    description: 'Strong flagship model',
    context: '128K'
  },
  {
    id: 'openai/gpt-5',
    name: 'GPT-5',
    provider: 'OpenAI',
    description: 'OpenAI flagship',
    context: '128K'
  },
  {
    id: 'openai/gpt-4o',
    name: 'GPT-4o',
    provider: 'OpenAI',
    description: 'Reliable workhorse',
    context: '128K'
  },
  {
    id: 'openai/gpt-oss-120b',
    name: 'GPT-OSS 120B',
    provider: 'OpenAI',
    description: 'Open-weight MoE, Apache 2.0',
    context: '131K'
  },
  {
    id: 'openai/gpt-oss-20b',
    name: 'GPT-OSS 20B',
    provider: 'OpenAI',
    description: 'Lightweight open-weight, runs on 16GB',
    context: '131K'
  },
  // ── DeepSeek ──
  {
    id: 'deepseek/deepseek-v3.2',
    name: 'DeepSeek V3.2',
    provider: 'DeepSeek',
    description: 'GPT-5 class, extremely cheap',
    context: '128K'
  },
  {
    id: 'deepseek/deepseek-chat',
    name: 'DeepSeek V3',
    provider: 'DeepSeek',
    description: 'Fast and capable',
    context: '128K'
  },
  {
    id: 'deepseek/deepseek-r1',
    name: 'DeepSeek R1',
    provider: 'DeepSeek',
    description: 'Strong reasoning model',
    context: '128K'
  },
  // ── Qwen ──
  {
    id: 'qwen/qwen3.5-plus-02-15',
    name: 'Qwen 3.5 Plus',
    provider: 'Qwen',
    description: 'Latest Qwen flagship',
    context: '131K'
  },
  {
    id: 'qwen/qwen3-coder',
    name: 'Qwen3 Coder 480B',
    provider: 'Qwen',
    description: 'Frontier agentic coding MoE',
    context: '262K'
  },
  {
    id: 'qwen/qwen3-235b-a22b',
    name: 'Qwen3 235B',
    provider: 'Qwen',
    description: 'Powerful MoE model',
    context: '131K'
  },
  {
    id: 'qwen/qwen-2.5-72b-instruct',
    name: 'Qwen 2.5 72B',
    provider: 'Qwen',
    description: 'Strong open model',
    context: '131K'
  },
  {
    id: 'qwen/qwen-2.5-coder-32b-instruct',
    name: 'Qwen 2.5 Coder 32B',
    provider: 'Qwen',
    description: 'Strong coding model',
    context: '131K'
  },
  {
    id: 'qwen/qwq-32b',
    name: 'QwQ 32B',
    provider: 'Qwen',
    description: 'Reasoning model, competitive with o1-mini',
    context: '131K'
  },
  // ── Meta ──
  {
    id: 'meta-llama/llama-4-maverick',
    name: 'Llama 4 Maverick',
    provider: 'Meta',
    description: 'Latest Meta flagship',
    context: '128K'
  },
  {
    id: 'meta-llama/llama-4-scout',
    name: 'Llama 4 Scout',
    provider: 'Meta',
    description: 'Efficient Meta model',
    context: '128K'
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct',
    name: 'Llama 3.3 70B',
    provider: 'Meta',
    description: 'Solid all-rounder',
    context: '128K'
  },
  {
    id: 'meta-llama/llama-3.1-405b-instruct',
    name: 'Llama 3.1 405B',
    provider: 'Meta',
    description: 'Largest open model',
    context: '128K'
  },
  {
    id: 'meta-llama/llama-3.1-8b-instruct',
    name: 'Llama 3.1 8B',
    provider: 'Meta',
    description: 'Lightweight speed option',
    context: '128K'
  },
  // ── Google (Open) ──
  {
    id: 'google/gemma-3-27b-it',
    name: 'Gemma 3 27B',
    provider: 'Google',
    description: 'Multimodal open model, 140+ languages',
    context: '128K'
  },
  // ── Z.AI (GLM) ──
  {
    id: 'z-ai/glm-5',
    name: 'GLM-5',
    provider: 'Z.AI',
    description: 'Latest GLM flagship',
    context: '128K'
  },
  {
    id: 'z-ai/glm-4.7',
    name: 'GLM-4.7',
    provider: 'Z.AI',
    description: 'Strong coding + agent tasks',
    context: '128K'
  },
  // ── Mistral ──
  {
    id: 'mistralai/mistral-large-2512',
    name: 'Mistral Large 3',
    provider: 'Mistral',
    description: '675B MoE, Apache 2.0, multimodal',
    context: '262K'
  },
  {
    id: 'mistralai/mixtral-8x22b-instruct',
    name: 'Mixtral 8x22B',
    provider: 'Mistral',
    description: 'MoE powerhouse',
    context: '65K'
  },
  {
    id: 'mistralai/mistral-medium-3.1',
    name: 'Mistral Medium 3.1',
    provider: 'Mistral',
    description: 'Balanced Mistral model',
    context: '128K'
  },
  // ── Hermes ──
  {
    id: 'nousresearch/hermes-4-70b',
    name: 'Hermes 4 70B',
    provider: 'Nous Research',
    description: 'Uncensored champion',
    context: '128K'
  },
  {
    id: 'nousresearch/hermes-4-405b',
    name: 'Hermes 4 405B',
    provider: 'Nous Research',
    description: 'Uncensored 405B, hybrid reasoning',
    context: '131K'
  },
  {
    id: 'nousresearch/hermes-3-llama-3.1-70b',
    name: 'Hermes 3 70B',
    provider: 'Nous Research',
    description: 'Classic uncensored',
    context: '128K'
  },
  {
    id: 'nousresearch/hermes-3-llama-3.1-405b',
    name: 'Hermes 3 405B',
    provider: 'Nous Research',
    description: 'Uncensored 405B legacy',
    context: '128K'
  },
  // ── MiniMax ──
  {
    id: 'minimax/minimax-m2.5',
    name: 'MiniMax M2.5',
    provider: 'MiniMax',
    description: 'SWE-Bench 80.2%, agentic coding',
    context: '205K'
  },
  // ── Other ──
  {
    id: 'moonshotai/kimi-k2',
    name: 'Kimi K2',
    provider: 'Moonshot AI',
    description: '1T MoE instruct, tool-use',
    context: '256K'
  },
  {
    id: 'moonshotai/kimi-k2.5',
    name: 'Kimi K2.5',
    provider: 'Moonshot AI',
    description: 'Native multimodal, agent swarm',
    context: '256K'
  },
  {
    id: 'perplexity/sonar',
    name: 'Perplexity Sonar',
    provider: 'Perplexity',
    description: 'Web-grounded answers',
    context: '128K'
  },
  // ── Xiaomi ──
  {
    id: 'xiaomi/mimo-v2-flash',
    name: 'MiMo-V2 Flash',
    provider: 'Xiaomi',
    description: '309B MoE, #1 open-source on SWE-bench',
    context: '256K'
  },
  // ── Xiaomi ──
  {
    id: 'xiaomi/mimo-v2-pro',
    name: 'MiMo-V2 Pro',
    provider: 'Xiaomi',
    description: '1T flagship, #1 Programming on OpenRouter',
    context: '1M'
  },
  // ── Z.AI ──
  {
    id: 'z-ai/glm-5-turbo',
    name: 'GLM 5 Turbo',
    provider: 'Z.AI',
    description: 'Fast agentic inference, 203K context',
    context: '203K'
  },
  // ── NVIDIA ──
  {
    id: 'nvidia/nemotron-3-super-120b-a12b',
    name: 'Nemotron 3 Super',
    provider: 'NVIDIA',
    description: 'Hybrid Mamba-Transformer, 1M context',
    context: '262K'
  },
  // ── Google ──
  {
    id: 'google/gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro',
    provider: 'Google',
    description: 'Latest Gemini 3.1, advanced reasoning',
    context: '1M'
  }
]

export function ModelSelector() {
  const { defaultModel, autoSwitchedModel, setDefaultModel, apiKey, providerKeys, raceApiUrl, raceApiKey, setShowSettings } = useStore()
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [offlineModels, setOfflineModels] = useState<string[]>([OFFLINE_MODEL])

  useEffect(() => {
    const ob = getOllamaBridge()
    if (ob) {
      ob.listModels().then((list) => {
        if (list && list.length > 0) {
          // Chat models only (OCR stays with the file reader); other anything-1 tags are aliases of OFFLINE_MODEL.
          const chat = list.filter((m) => isSupportedChatModel(m) && (m === OFFLINE_MODEL || normalizeModelKey(m) !== normalizeModelKey(OFFLINE_MODEL)))
          setOfflineModels(Array.from(new Set([OFFLINE_MODEL, ...chat])))
        }
      }).catch(() => {})
    }
  }, [])

  // OpenRouter catalogue is usable with an OpenRouter key or the self-hosted proxy.
  const openRouterReady = !!apiKey || (!!raceApiUrl && !!raceApiKey)
  const q = query.trim().toLowerCase()
  const match = (text: string) => !q || text.toLowerCase().includes(q)

  // Deduplicate models across ALL provider keys + OpenRouter so each model appears ONCE,
  // with a count of how many API keys / sources support it (for automatic failover).
  type PooledEntry = {
    normKey: string
    id: string
    name: string
    group: string
    keyCount: number
    sources: Set<string>
    context?: string
  }

  const pooled = new Map<string, PooledEntry>()

  // 1. Direct provider keys (multiple keys for the same provider/model merge into one entry)
  for (const k of providerKeys) {
    const providerName = getProvider(k.provider).name
    const sourceLabel = k.label || providerName
    const seenInThisKey = new Set<string>()
    for (const m of k.models) {
      if (!isSupportedChatModel(m)) continue
      const norm = normalizeModelKey(m)
      if (seenInThisKey.has(norm)) continue
      seenInThisKey.add(norm)

      const existing = pooled.get(norm)
      if (existing) {
        existing.keyCount += 1
        existing.sources.add(sourceLabel)
      } else {
        const known = MODELS.find((x) => normalizeModelKey(x.id) === norm)
        pooled.set(norm, {
          normKey: norm,
          id: poolModelId(m),
          name: known ? `${known.name} (${m})` : m,
          group: providerName,
          keyCount: 1,
          sources: new Set([sourceLabel]),
          context: known?.context,
        })
      }
    }
  }

  // 2. OpenRouter / Proxy catalogue (merges into existing direct entry if same model exists, otherwise adds under OpenRouter)
  if (openRouterReady) {
    for (const m of MODELS) {
      const norm = normalizeModelKey(m.id)
      const existing = pooled.get(norm)
      if (existing) {
        existing.keyCount += 1
        existing.sources.add('OpenRouter')
        if (!existing.context) existing.context = m.context
      } else {
        pooled.set(norm, {
          normKey: norm,
          id: m.id,
          name: m.name,
          group: 'OpenRouter',
          keyCount: 1,
          sources: new Set([`${m.provider} · OpenRouter`]),
          context: m.context,
        })
      }
    }
  }

  // 3. Offline Local Models (Ollama)
  const seenOfflineBases = new Set<string>()
  for (const om of offlineModels) {
    const norm = normalizeModelKey(om)
    if (seenOfflineBases.has(norm)) continue
    seenOfflineBases.add(norm)

    const displayName = norm.includes('anything-1') ? 'Anything-1 3B (Offline)' : `${om} (Offline)`
    const existing = pooled.get(norm)
    if (existing) {
      existing.sources.add('Local System (Offline)')
    } else {
      pooled.set(norm, {
        normKey: norm,
        id: poolModelId(om.replace(/:latest$/, '')),
        name: displayName,
        group: 'Offline Models',
        keyCount: 1,
        sources: new Set(['Local System · Ollama (Offline)']),
        context: '32K',
      })
    }
  }

  // Group deduplicated models cleanly by provider name
  const groupMap = new Map<string, PooledEntry[]>()
  for (const entry of pooled.values()) {
    const sourcesText = Array.from(entry.sources).join(', ')
    if (!match(`${entry.name} ${entry.normKey} ${entry.group} ${sourcesText}`)) continue
    const list = groupMap.get(entry.group) ?? []
    list.push(entry)
    groupMap.set(entry.group, list)
  }

  // Pin "Offline Models" at top of groups
  const sortedTitles = Array.from(groupMap.keys()).sort((a, b) => {
    if (a === 'Offline Models') return -1
    if (b === 'Offline Models') return 1
    return a.localeCompare(b)
  })

  const groups = sortedTitles.map((title) => ({
    title,
    items: (groupMap.get(title) ?? []).map((it) => ({
      id: it.id,
      normKey: it.normKey,
      name: it.name,
      group: it.group,
      keyCount: it.keyCount,
      meta: [Array.from(it.sources).join(' · '), it.context].filter(Boolean).join(' · '),
    })),
  }))

  const activeNorm = defaultModel === 'auto' ? null : normalizeModelKey(defaultModel)
  const activePooled = activeNorm ? pooled.get(activeNorm) : undefined
  const direct = parseDirectModel(defaultModel)
  const pool = parsePoolModel(defaultModel)
  const isCurrentOffline = activePooled?.group === 'Offline Models' || (defaultModel && defaultModel.includes('anything-1'))
  const activeName = defaultModel === 'auto'
    ? 'Auto · best fit for each prompt'
    : activePooled
      ? modelLabel(defaultModel)
      : direct
        ? `${direct.model} (key removed)`
        : pool
          ? `${pool} (key removed)`
          : (MODELS.find(m => m.id === defaultModel)?.name ?? modelLabel(defaultModel))
  const activeKeyCount = activePooled?.keyCount ?? 0
  const nothing = pooled.size === 0
  // True when the current model was chosen by mid-answer failover, not by the user.
  const wasAutoSwitched = !!autoSwitchedModel && activeNorm !== null && normalizeModelKey(autoSwitchedModel) === activeNorm

  const close = () => { setIsOpen(false); setQuery('') }

  return (
    <div className="relative">
      <label className="text-xs theme-secondary mb-1 block">Model</label>
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className="w-full flex items-center justify-between gap-2 px-3 py-2
          bg-theme-bg border border-theme-primary rounded-lg
          hover:bg-theme-accent/40 transition-colors text-sm"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 flex-shrink-0" />
          <span className="truncate">{nothing ? 'Add an API key' : activeName}</span>
          {wasAutoSwitched && (
            <span
              className="flex-shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 border border-amber-500/40 text-amber-400"
              title="Auto-switched mid-answer because the previous model was unavailable"
            >
              auto
            </span>
          )}
          {!nothing && isCurrentOffline && (
            <span
              className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-cyan-500/15 border border-cyan-500/40 text-cyan-400"
              title="Running locally offline via Ollama without internet"
            >
              <HardDrive className="w-2.5 h-2.5" />
              offline
            </span>
          )}
          {!nothing && !isCurrentOffline && activeKeyCount > 1 && (
            <span
              className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-theme-brand/15 border border-theme-brand/40"
              style={{ color: 'var(--brand)' }}
              title={`Auto-switches across ${activeKeyCount} API keys if one runs out of quota`}
            >
              <KeyRound className="w-2.5 h-2.5" />
              {activeKeyCount}
            </span>
          )}
        </div>
        <ChevronDown className={`w-4 h-4 flex-shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-10" onClick={close} />

          <div className="absolute top-full left-0 right-0 mt-1 z-20
            bg-theme-dim border border-theme-primary rounded-xl
            shadow-2xl max-h-96 overflow-y-auto"
          >
            {nothing ? (
              <div className="p-4 text-sm">
                <p className="theme-secondary mb-3">Add an API key to see models.</p>
                <button
                  onClick={() => { close(); setShowSettings(true) }}
                  className="w-full py-2 rounded-lg text-sm font-medium"
                  style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
                >
                  Open Settings
                </button>
              </div>
            ) : (
              <>
                <div className="sticky top-0 p-2 bg-theme-dim border-b border-theme-primary">
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search models"
                    aria-label="Search models"
                    className="w-full px-3 py-1.5 text-sm rounded-lg bg-theme-bg border border-theme-primary focus:outline-none"
                  />
                </div>
                <button
                  onClick={() => { setDefaultModel('auto'); close() }}
                  aria-pressed={defaultModel === 'auto'}
                  className={`w-full flex items-start gap-3 px-3 py-2 text-left hover:bg-theme-accent transition-colors border-b border-theme-primary ${defaultModel === 'auto' ? 'bg-theme-accent' : ''}`}
                >
                  <Sparkles className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium">Auto</div>
                    <div className="text-xs theme-secondary">Choose a capable model based on the task</div>
                  </div>
                  {defaultModel === 'auto' && <Check className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />}
                </button>
                {groups.length === 0 && (
                  <div className="px-3 py-4 text-xs theme-secondary text-center">No matching models</div>
                )}
                {groups.map((g) => (
                  <div key={g.title} className="py-1">
                    <div className="px-3 pt-2 pb-1 text-[11px] font-medium flex items-center gap-1.5">
                      {g.title === 'Offline Models' ? (
                        <>
                          <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
                          <span className="font-semibold text-cyan-400 uppercase tracking-wider text-[10px]">Offline Models</span>
                        </>
                      ) : (
                        <span className="theme-secondary">{g.title}</span>
                      )}
                    </div>
                    {g.items.map((model) => {
                      const isSelected = activeNorm === model.normKey
                      const isOffline = model.group === 'Offline Models'
                      return (
                        <button
                          key={model.id}
                          onClick={() => { setDefaultModel(model.id); close() }}
                          className={`w-full flex items-start gap-2.5 px-3 py-2 text-left
                            hover:bg-theme-accent transition-colors
                            ${isSelected ? 'bg-theme-accent' : ''}`}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-sm font-medium truncate">{model.name}</span>
                              {isOffline ? (
                                <span className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-cyan-500/15 border border-cyan-500/40 text-cyan-400">
                                  <HardDrive className="w-2.5 h-2.5" />
                                  offline
                                </span>
                              ) : (
                                <span
                                  className={`flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                    model.keyCount > 1
                                      ? 'bg-theme-brand/15 border-theme-brand/40'
                                      : 'bg-theme-bg/60 border-theme-primary/30 theme-secondary'
                                  }`}
                                  style={model.keyCount > 1 ? { color: 'var(--brand)' } : undefined}
                                  title={
                                    model.keyCount > 1
                                      ? `${model.keyCount} API keys available — auto-switches if one runs out`
                                      : '1 API key available'
                                  }
                                >
                                  <KeyRound className="w-2.5 h-2.5" />
                                  {model.keyCount} {model.keyCount === 1 ? 'key' : 'keys'}
                                </span>
                              )}
                            </div>
                            <div className="text-xs theme-secondary truncate mt-0.5">{model.meta}</div>
                          </div>
                          {isSelected && <Check className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />}
                        </button>
                      )
                    })}
                  </div>
                ))}
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export { MODELS }
