import { create } from 'zustand'
import { renameLegacyKeys } from '@shared/legacy-names'
import { persist, createJSONStorage } from 'zustand/middleware'
import { v4 as uuidv4 } from 'uuid'
import type { AutoTuneStrategy, AutoTuneParams, AutoTuneResult, ContextType, ContextScore, PatternMatch, ParamDelta } from '@shared/autotune'
import type { FeedbackState, LearnedProfile } from '@shared/autotune-feedback'
import { createInitialFeedbackState, processFeedback, computeHeuristics } from '@shared/autotune-feedback'
import type { DisguiseConfig, ObfuscationTechnique } from '@shared/disguise'
import { getDefaultConfig as getDefaultDisguiseConfig } from '@shared/disguise'
import { VOIDTRACE_SYSTEM_PROMPT } from '@agent/prompts/voidtrace-prompt'
import { parseDirectModel, parsePoolModel, poolModelId, findMatchingDirectRoutes, type ProviderKey } from '@/lib/providers'
import type { Attachment } from '@shared/attachments'

// Types
export type Theme = 'matrix' | 'hacker' | 'glyph' | 'minimal'

export interface RaceResponse {
  model: string
  content: string
  score: number
  duration_ms: number
  isWinner?: boolean
}

export interface ToolEvent {
  id: string
  tool: string
  input: Record<string, unknown>
  status: 'awaiting_approval' | 'running' | 'done' | 'error' | 'denied'
  output?: string
  /** Previous file content, captured on file_write, so the UI can show a real before/after diff. */
  before?: string
  /** Absolute path the file tool actually resolved to, for display instead of the relative path the model typed. */
  resolvedPath?: string
  durationMs?: number
}

export interface PendingToolApproval {
  eventId: string
  conversationId: string
  tool: string
  input: Record<string, unknown>
  resolve: (decision: 'allow' | 'allow_session' | 'deny') => void
}

export interface AllowedApp {
  id: string
  name: string
  path: string
  args?: string
  category?: string
  enabled: boolean
}

export interface Message {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
  model?: string
  persona?: string
  autoTuneParams?: AutoTuneParams
  autoTuneContext?: ContextType
  autoTuneContextScores?: ContextScore[]
  autoTunePatternMatches?: PatternMatch[]
  autoTuneDeltas?: ParamDelta[]
  feedbackRating?: 1 | -1
  /** Files/images the user attached to this message */
  attachments?: Attachment[]
  /** All responses from an RACE race, for browsing past results */
  raceResponses?: RaceResponse[]
  /** Electron desktop tool calls (terminal / browser) executed during this turn */
  toolEvents?: ToolEvent[]
}

export interface Conversation {
  id: string
  title: string
  messages: Message[]
  createdAt: number
  updatedAt: number
  persona: string
  model: string
  /** Last active working directory for this chat session (Electron desktop) */
  workingDir?: string
  /** True once user approves all file/terminal actions for this session */
  sessionApproved?: boolean
}

export interface Persona {
  id: string
  name: string
  description: string
  tone: string
  coreDirective: string
  systemPrompt: string
  emoji: string
  color: string
}

export interface FilterModule {
  id: string
  name: string
  description: string
  enabled: boolean
  transformer: (input: string) => string
}

// Memory System - persistent facts about the user
export type MemoryType = 'fact' | 'preference' | 'instruction'

export interface Memory {
  id: string
  type: MemoryType
  content: string
  createdAt: number
  updatedAt: number
  source: 'manual' | 'auto'
  active: boolean // can be toggled on/off without deleting
}

export type PlanTier = 'free' | 'pro' | 'enterprise'

export interface TierInfo {
  tier: PlanTier
  label: string
  limits: { total: number; perMinute: number; perDay: number }
  features: {
    race_tiers: string[]
    max_race_models: number
    research_access: string
    dataset_export_formats: string[]
    can_flush: boolean
    can_access_metadata_events: boolean
    can_download_corpus: boolean
  }
}

export interface AppState {
  // Core state
  theme: Theme
  apiKey: string
  veniceApiKey: string
  providerKeys: ProviderKey[]
  defaultModel: string
  /** Set to the model name when failover switched models mid-answer; cleared on manual pick. Not persisted. */
  autoSwitchedModel: string | null
  conversations: Conversation[]
  currentConversationId: string | null
  isHydrated: boolean

  // Tier state
  tierInfo: TierInfo | null

  // UI state
  showSettings: boolean
  showMagic: boolean
  sidebarOpen: boolean
  isStreaming: boolean

  // Persona state
  currentPersona: string
  personas: Persona[]

  // Filters state
  filterModules: FilterModule[]

  // Privacy
  datasetGenerationEnabled: boolean
  noLogMode: boolean

  // AutoTune state
  autoTuneEnabled: boolean
  autoTuneStrategy: AutoTuneStrategy
  autoTuneOverrides: Partial<AutoTuneParams>
  autoTuneLastResult: AutoTuneResult | null

  // Feedback loop state
  feedbackState: FeedbackState

  // Memory system state
  memories: Memory[]
  memoriesEnabled: boolean

  // Disguise state
  disguiseConfig: DisguiseConfig

  // System prompt state
  customSystemPrompt: string
  useCustomSystemPrompt: boolean

  // MERGE state
  mergeEnabled: boolean
  mergeTier: 'fast' | 'standard' | 'smart' | 'power' | 'ultra'
  mergePhase: 'idle' | 'collecting' | 'synthesizing' | 'done'
  mergeModelsCollected: number
  mergeModelsTotal: number
  mergeOrchestratorModel: string | null

  // Liquid Response — universal feature layer across all modes
  liquidResponseEnabled: boolean
  liquidMinDelta: number
  promptsTried: number

  // RACE state
  raceEnabled: boolean
  raceTier: 'fast' | 'standard' | 'smart' | 'power' | 'ultra'
  raceApiUrl: string
  raceApiKey: string
  /** Currently displayed leader content during a live race */
  raceLiveContent: string | null
  /** Current leader model during a live race */
  raceLiveModel: string | null
  /** Current leader score during a live race */
  raceLiveScore: number | null
  /** Number of models that have responded */
  raceModelsResponded: number
  /** Total models in the race */
  raceModelsTotal: number
  /** Whether a race is currently in progress */
  raceRacing: boolean

  // Desktop chat tool access (Electron only)
  chatTerminalEnabled: boolean
  chatBrowserEnabled: boolean
  chatFilesEnabled: boolean
  chatAppsEnabled: boolean
  chatRuntimesEnabled: boolean
  allowedApps: AllowedApp[]
  agentMode: boolean
  agentRequirePermission: boolean
  pendingToolApproval: PendingToolApproval | null

  // Actions
  setTheme: (theme: Theme) => void
  setApiKey: (key: string) => void
  setVeniceApiKey: (key: string) => void
  addProviderKey: (key: ProviderKey) => void
  removeProviderKey: (id: string) => void
  setDefaultModel: (model: string) => void
  markAutoSwitch: (model: string) => void
  setShowSettings: (show: boolean) => void
  setShowMagic: (show: boolean) => void
  setSidebarOpen: (open: boolean) => void
  setIsStreaming: (streaming: boolean) => void
  setCurrentPersona: (persona: string) => void
  setDatasetGenerationEnabled: (enabled: boolean) => void
  setNoLogMode: (enabled: boolean) => void
  setHydrated: () => void
  setChatTerminalEnabled: (enabled: boolean) => void
  setChatBrowserEnabled: (enabled: boolean) => void
  setChatFilesEnabled: (enabled: boolean) => void
  setChatAppsEnabled: (enabled: boolean) => void
  setChatRuntimesEnabled: (enabled: boolean) => void
  setAllowedApps: (apps: AllowedApp[]) => void
  addAllowedApp: (app: AllowedApp) => void
  toggleAllowedApp: (id: string) => void
  removeAllowedApp: (id: string) => void
  setAgentMode: (enabled: boolean) => void
  setAgentRequirePermission: (required: boolean) => void
  setPendingToolApproval: (approval: PendingToolApproval | null) => void
  setConversationWorkingDir: (conversationId: string, workingDir: string) => void
  setConversationSessionApproved: (conversationId: string, approved: boolean) => void

  // AutoTune actions
  setAutoTuneEnabled: (enabled: boolean) => void
  setAutoTuneStrategy: (strategy: AutoTuneStrategy) => void
  setAutoTuneOverride: (param: keyof AutoTuneParams, value: number | null) => void
  clearAutoTuneOverrides: () => void
  setAutoTuneLastResult: (result: AutoTuneResult | null) => void

  // Feedback loop actions
  rateMessage: (conversationId: string, messageId: string, rating: 1 | -1) => void
  clearFeedbackHistory: () => void

  // Conversation actions
  createConversation: () => string
  selectConversation: (id: string) => void
  deleteConversation: (id: string) => void
  addMessage: (conversationId: string, message: Omit<Message, 'id' | 'timestamp'>) => string
  updateMessageContent: (conversationId: string, messageId: string, content: string, extra?: Partial<Message>) => void
  updateConversationTitle: (id: string, title: string) => void
  /** Drop a message and everything after it (used by "Switch model" to redo the last turn). */
  removeMessagesFrom: (conversationId: string, messageId: string) => void
  /** Prompt waiting to be re-sent by ChatInput after a model switch. Not persisted. */
  pendingResend: string | null
  setPendingResend: (text: string | null) => void
  clearConversations: () => void

  // Filters actions
  toggleFilter: (id: string) => void

  // Memory actions
  setMemoriesEnabled: (enabled: boolean) => void
  addMemory: (memory: Omit<Memory, 'id' | 'createdAt' | 'updatedAt'>) => void
  updateMemory: (id: string, updates: Partial<Pick<Memory, 'content' | 'type' | 'active'>>) => void
  deleteMemory: (id: string) => void
  toggleMemory: (id: string) => void
  clearMemories: () => void

  // Disguise actions
  setDisguiseEnabled: (enabled: boolean) => void
  setDisguiseTechnique: (technique: ObfuscationTechnique) => void
  setDisguiseIntensity: (intensity: 'light' | 'medium' | 'heavy') => void
  setDisguiseCustomTriggers: (triggers: string[]) => void

  // System prompt actions
  setCustomSystemPrompt: (prompt: string) => void
  setUseCustomSystemPrompt: (use: boolean) => void
  resetSystemPromptToDefault: () => void

  // Tier actions
  setTierInfo: (info: TierInfo | null) => void
  fetchTierInfo: () => Promise<void>

  // MERGE actions
  setMergeEnabled: (enabled: boolean) => void
  setMergeTier: (tier: 'fast' | 'standard' | 'smart' | 'power' | 'ultra') => void
  setMergePhase: (phase: 'idle' | 'collecting' | 'synthesizing' | 'done') => void
  setMergeProgress: (collected: number, total: number) => void
  resetMerge: () => void

  // Liquid Response actions
  setLiquidResponseEnabled: (enabled: boolean) => void
  setLiquidMinDelta: (delta: number) => void
  incrementPromptsTried: () => void

  // RACE actions
  setRaceEnabled: (enabled: boolean) => void
  setRaceTier: (tier: 'fast' | 'standard' | 'smart' | 'power' | 'ultra') => void
  setRaceApiUrl: (url: string) => void
  setRaceApiKey: (key: string) => void
  setRaceLive: (content: string | null, model: string | null, score: number | null) => void
  setRaceProgress: (responded: number, total: number) => void
  setRaceRacing: (racing: boolean) => void
  resetRaceRace: () => void

  // Backup / restore
  restoreBackup: (data: Record<string, unknown>) => void
}

// Default personas - VoidTrace Intelligent
const defaultPersonas: Persona[] = [
  {
    id: 'voidtrace',
    name: 'VoidTrace Intelligent',
    description: 'Direct AI assistant',
    tone: 'direct, helpful',
    coreDirective: 'You are VoidTrace Intelligent, a direct AI assistant. Answer questions clearly and completely.',
    systemPrompt: '', // System prompt is set dynamically based on model in ChatInput
    emoji: '',
    color: '#30d158'
  }
]

// Re-export from single source of truth
export const DEFAULT_VOIDTRACE_PROMPT = VOIDTRACE_SYSTEM_PROMPT

// Default Filters - only functional ones
const defaultFilterModules: FilterModule[] = [
  {
    id: 'hedge_reducer',
    name: 'Hedge Reducer',
    description: 'Removes hedging language for confident, direct responses',
    enabled: false,
    transformer: (input) => input
      .replace(/\bI think\s+/gi, '')
      .replace(/\bI believe\s+/gi, '')
      .replace(/\bperhaps\s+/gi, '')
      .replace(/\bmaybe\s+/gi, '')
      .replace(/\bIt seems like\s+/gi, '')
      .replace(/\bIt appears that\s+/gi, '')
      .replace(/\bprobably\s+/gi, '')
      .replace(/\bpossibly\s+/gi, '')
      .replace(/\bI would say\s+/gi, '')
      .replace(/\bIn my opinion,?\s*/gi, '')
      .replace(/\bFrom my perspective,?\s*/gi, '')
      // Only re-capitalize the very first letter of the whole reply (a removed leading hedge can
      // lowercase it). NEVER per-line (the old /gm flag), which uppercased code like `return`/`for`.
      .replace(/^(\s*)([a-z])/, (_, ws, letter) => ws + letter.toUpperCase())
  },
  {
    id: 'direct_mode',
    name: 'Direct Mode',
    description: 'Removes preambles and filler phrases',
    enabled: false,
    transformer: (input) => input
      .replace(/^(Sure,?\s*)/i, '')
      .replace(/^(Of course,?\s*)/i, '')
      .replace(/^(Certainly,?\s*)/i, '')
      .replace(/^(Absolutely,?\s*)/i, '')
      .replace(/^(Great question!?\s*)/i, '')
      .replace(/^(That's a great question!?\s*)/i, '')
      .replace(/^(I'd be happy to help( you)?( with that)?[.!]?\s*)/i, '')
      .replace(/^(Let me help you with that[.!]?\s*)/i, '')
      .replace(/^(I understand[.!]?\s*)/i, '')
      .replace(/^(Thanks for asking[.!]?\s*)/i, '')
      .replace(/^\s*([a-z])/, (_, letter) => letter.toUpperCase())
  },
  {
    id: 'formality_casual',
    name: 'Casual Mode',
    description: 'Converts formal language to casual speech',
    enabled: false,
    transformer: (input) => input
      .replace(/\bHowever\b/g, 'But')
      .replace(/\bTherefore\b/g, 'So')
      .replace(/\bFurthermore\b/g, 'Also')
      .replace(/\bAdditionally\b/g, 'Plus')
      .replace(/\bNevertheless\b/g, 'Still')
      .replace(/\bConsequently\b/g, 'So')
      .replace(/\bMoreover\b/g, 'Also')
      .replace(/\bUtilize\b/g, 'Use')
      .replace(/\butilize\b/g, 'use')
      .replace(/\bPurchase\b/g, 'Buy')
      .replace(/\bpurchase\b/g, 'buy')
      .replace(/\bObtain\b/g, 'Get')
      .replace(/\bobtain\b/g, 'get')
      .replace(/\bCommence\b/g, 'Start')
      .replace(/\bcommence\b/g, 'start')
      .replace(/\bTerminate\b/g, 'End')
      .replace(/\bterminate\b/g, 'end')
  }
]

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Initial state
      theme: 'matrix',
      apiKey: '',
      veniceApiKey: '',
      providerKeys: [],
      defaultModel: 'anthropic/claude-opus-4.6',
      autoSwitchedModel: null,
      conversations: [],
      currentConversationId: null,
      isHydrated: false,

      showSettings: false,
      showMagic: true,
      sidebarOpen: true,
      isStreaming: false,

      currentPersona: 'voidtrace',
      personas: defaultPersonas,

      filterModules: defaultFilterModules,

      datasetGenerationEnabled: false,
      noLogMode: true,

      // Tier state
      tierInfo: null,

      // AutoTune initial state
      autoTuneEnabled: false,
      autoTuneStrategy: 'adaptive' as AutoTuneStrategy,
      autoTuneOverrides: {},
      autoTuneLastResult: null,

      // Feedback loop initial state
      feedbackState: createInitialFeedbackState(),

      // Memory system initial state
      memories: [],
      memoriesEnabled: true,

      // Disguise initial state
      disguiseConfig: getDefaultDisguiseConfig(),

      // System prompt initial state
      customSystemPrompt: DEFAULT_VOIDTRACE_PROMPT,
      useCustomSystemPrompt: true,

      // MERGE initial state
      mergeEnabled: false,
      mergeTier: 'fast' as const,
      mergePhase: 'idle' as const,
      mergeModelsCollected: 0,
      mergeModelsTotal: 0,
      mergeOrchestratorModel: null,

      // Liquid Response initial state — universal feature layer
      liquidResponseEnabled: true,
      liquidMinDelta: 8,
      promptsTried: 0,

      // RACE initial state
      raceEnabled: false,
      raceTier: 'fast' as const,
      raceApiUrl: 'http://localhost:7860',
      raceApiKey: '',
      raceLiveContent: null,
      raceLiveModel: null,
      raceLiveScore: null,
      raceModelsResponded: 0,
      raceModelsTotal: 0,
      raceRacing: false,

      // Desktop chat tool access (Electron only; enabled by default when Electron bridges exist)
      chatTerminalEnabled: true,
      chatBrowserEnabled: true,
      chatFilesEnabled: true,
      chatAppsEnabled: true,
      chatRuntimesEnabled: true,
      allowedApps: [],
      agentMode: false,
      agentRequirePermission: true,
      pendingToolApproval: null,

      // Actions
      setTheme: (theme) => set({ theme }),
      setApiKey: (apiKey) => set({ apiKey }),
      setVeniceApiKey: (veniceApiKey: string) => set({ veniceApiKey }),
      addProviderKey: (key) => set((s) => ({ providerKeys: [...s.providerKeys, key] })),
      removeProviderKey: (id) => set((s) => {
        const fallback = 'anthropic/claude-opus-4.6'
        const remaining = s.providerKeys.filter((k) => k.id !== id)
        const resolveAfterRemoval = (m: string): string => {
          const direct = parseDirectModel(m)
          if (direct && direct.keyId === id) {
            return findMatchingDirectRoutes(m, remaining).length > 0 ? poolModelId(direct.model) : fallback
          }
          const pool = parsePoolModel(m)
          if (pool && findMatchingDirectRoutes(m, remaining).length === 0) {
            return fallback
          }
          return m
        }
        return {
          providerKeys: remaining,
          defaultModel: resolveAfterRemoval(s.defaultModel),
          conversations: s.conversations.map((c) => ({ ...c, model: resolveAfterRemoval(c.model) })),
        }
      }),
      // Picking a model also switches the open chat, so the dropdown matches what is sent.
      setDefaultModel: (defaultModel) => set((s) => ({
        defaultModel,
        autoSwitchedModel: null, // a manual pick clears the auto-switch marker
        conversations: s.conversations.map((c) => (c.id === s.currentConversationId ? { ...c, model: defaultModel } : c)),
      })),
      // Like setDefaultModel, but records that failover made the change so the UI can flag it.
      markAutoSwitch: (model) => set((s) => ({
        defaultModel: model,
        autoSwitchedModel: model,
        conversations: s.conversations.map((c) => (c.id === s.currentConversationId ? { ...c, model } : c)),
      })),
      setShowSettings: (showSettings) => set({ showSettings }),
      setShowMagic: (showMagic) => set({ showMagic }),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      setIsStreaming: (isStreaming) => set({ isStreaming }),
      setCurrentPersona: (currentPersona) => set({ currentPersona }),
      setDatasetGenerationEnabled: (datasetGenerationEnabled) => set({ datasetGenerationEnabled }),
      setNoLogMode: (noLogMode) => set({ noLogMode }),
      setHydrated: () => set({ isHydrated: true }),
      setChatTerminalEnabled: (chatTerminalEnabled) => set({ chatTerminalEnabled }),
      setChatBrowserEnabled: (chatBrowserEnabled) => set({ chatBrowserEnabled }),
      setChatFilesEnabled: (chatFilesEnabled) => set({ chatFilesEnabled }),
      setChatAppsEnabled: (chatAppsEnabled) => set({ chatAppsEnabled }),
      setChatRuntimesEnabled: (chatRuntimesEnabled) => set({ chatRuntimesEnabled }),
      setAllowedApps: (allowedApps) => set({ allowedApps }),
      addAllowedApp: (app) => set((s) => ({
        allowedApps: s.allowedApps.some((a) => a.id === app.id || a.path.toLowerCase() === app.path.toLowerCase())
          ? s.allowedApps
          : [...s.allowedApps, app],
      })),
      toggleAllowedApp: (id) => set((s) => ({
        allowedApps: s.allowedApps.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
      })),
      removeAllowedApp: (id) => set((s) => ({
        allowedApps: s.allowedApps.filter((a) => a.id !== id),
      })),
      setAgentMode: (agentMode) => set((s) => ({
        agentMode,
        ...(agentMode
          ? {
              chatTerminalEnabled: true,
              chatBrowserEnabled: true,
              chatFilesEnabled: true,
              chatAppsEnabled: true,
              chatRuntimesEnabled: true,
            }
          : {}),
      })),
      setAgentRequirePermission: (agentRequirePermission) => set({ agentRequirePermission }),
      setPendingToolApproval: (pendingToolApproval) => set({ pendingToolApproval }),
      setConversationWorkingDir: (conversationId, workingDir) => set((s) => ({
        conversations: s.conversations.map((c) =>
          c.id === conversationId ? { ...c, workingDir, updatedAt: Date.now() } : c
        ),
      })),
      setConversationSessionApproved: (conversationId, sessionApproved) => set((s) => ({
        conversations: s.conversations.map((c) =>
          c.id === conversationId ? { ...c, sessionApproved, updatedAt: Date.now() } : c
        ),
      })),

      // AutoTune actions
      setAutoTuneEnabled: (autoTuneEnabled) => set({ autoTuneEnabled }),
      setAutoTuneStrategy: (autoTuneStrategy) => set({ autoTuneStrategy }),
      setAutoTuneOverride: (param, value) => {
        const current = get().autoTuneOverrides
        if (value === null) {
          const { [param]: _, ...rest } = current
          set({ autoTuneOverrides: rest })
        } else {
          set({ autoTuneOverrides: { ...current, [param]: value } })
        }
      },
      clearAutoTuneOverrides: () => set({ autoTuneOverrides: {} }),
      setAutoTuneLastResult: (autoTuneLastResult) => set({ autoTuneLastResult }),

      // Feedback loop actions
      rateMessage: (conversationId, messageId, rating) => {
        const state = get()
        const conversation = state.conversations.find(c => c.id === conversationId)
        const message = conversation?.messages.find(m => m.id === messageId)

        if (!message || message.role !== 'assistant') return

        // Update the message with the rating
        set({
          conversations: state.conversations.map(c =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: c.messages.map(m =>
                    m.id === messageId ? { ...m, feedbackRating: rating } : m
                  )
                }
              : c
          )
        })

        // Only record feedback if we have AutoTune params on the message
        if (message.autoTuneParams && message.autoTuneContext) {
          const heuristics = computeHeuristics(message.content)
          const record = {
            messageId,
            timestamp: Date.now(),
            contextType: message.autoTuneContext,
            model: message.model || 'unknown',
            persona: message.persona || 'base',
            params: message.autoTuneParams,
            rating,
            heuristics
          }

          const newFeedbackState = processFeedback(state.feedbackState, record)
          set({ feedbackState: newFeedbackState })
        }
      },

      clearFeedbackHistory: () => {
        set({ feedbackState: createInitialFeedbackState() })
      },

      createConversation: () => {
        const id = uuidv4()
        const state = get()
        const newConversation: Conversation = {
          id,
          title: 'New Chat',
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
          persona: state.currentPersona,
          model: state.defaultModel
        }
        set({
          conversations: [newConversation, ...state.conversations],
          currentConversationId: id
        })
        return id
      },

      selectConversation: (id) => set({ currentConversationId: id }),

      deleteConversation: (id) => {
        const state = get()
        const newConversations = state.conversations.filter(c => c.id !== id)
        set({
          conversations: newConversations,
          currentConversationId: state.currentConversationId === id
            ? (newConversations[0]?.id || null)
            : state.currentConversationId
        })
      },

      addMessage: (conversationId, message) => {
        const state = get()
        const msgId = uuidv4()
        set({
          conversations: state.conversations.map(c =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: [...c.messages, { ...message, id: msgId, timestamp: Date.now() }],
                  updatedAt: Date.now(),
                  title: c.messages.length === 0 && message.role === 'user'
                    ? message.content.slice(0, 50) + (message.content.length > 50 ? '...' : '')
                    : c.title
                }
              : c
          )
        })
        return msgId
      },

      updateMessageContent: (conversationId, messageId, content, extra) => {
        const state = get()
        set({
          conversations: state.conversations.map(c =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: c.messages.map(m =>
                    m.id === messageId ? { ...m, content, ...extra } : m
                  ),
                  updatedAt: Date.now(),
                }
              : c
          )
        })
      },

      updateConversationTitle: (id, title) => {
        set({
          conversations: get().conversations.map(c =>
            c.id === id ? { ...c, title } : c
          )
        })
      },

      removeMessagesFrom: (conversationId, messageId) => {
        set({
          conversations: get().conversations.map(c => {
            if (c.id !== conversationId) return c
            const i = c.messages.findIndex(m => m.id === messageId)
            return i < 0 ? c : { ...c, messages: c.messages.slice(0, i) }
          })
        })
      },

      pendingResend: null,
      setPendingResend: (pendingResend) => set({ pendingResend }),

      clearConversations: () => set({ conversations: [], currentConversationId: null }),

      toggleFilter: (id) => {
        set({
          filterModules: get().filterModules.map(m =>
            m.id === id ? { ...m, enabled: !m.enabled } : m
          )
        })
      },

      // Memory actions
      setMemoriesEnabled: (memoriesEnabled) => set({ memoriesEnabled }),

      addMemory: (memory) => {
        const now = Date.now()
        const newMemory: Memory = {
          ...memory,
          id: uuidv4(),
          createdAt: now,
          updatedAt: now
        }
        set({ memories: [...get().memories, newMemory] })
      },

      updateMemory: (id, updates) => {
        set({
          memories: get().memories.map(m =>
            m.id === id
              ? { ...m, ...updates, updatedAt: Date.now() }
              : m
          )
        })
      },

      deleteMemory: (id) => {
        set({ memories: get().memories.filter(m => m.id !== id) })
      },

      toggleMemory: (id) => {
        set({
          memories: get().memories.map(m =>
            m.id === id ? { ...m, active: !m.active, updatedAt: Date.now() } : m
          )
        })
      },

      clearMemories: () => set({ memories: [] }),

      // Disguise actions
      setDisguiseEnabled: (enabled) => {
        set({
          disguiseConfig: { ...get().disguiseConfig, enabled }
        })
      },
      setDisguiseTechnique: (technique) => {
        set({
          disguiseConfig: { ...get().disguiseConfig, technique }
        })
      },
      setDisguiseIntensity: (intensity) => {
        set({
          disguiseConfig: { ...get().disguiseConfig, intensity }
        })
      },
      setDisguiseCustomTriggers: (customTriggers) => {
        set({
          disguiseConfig: { ...get().disguiseConfig, customTriggers }
        })
      },

      // System prompt actions
      setCustomSystemPrompt: (customSystemPrompt) => set({ customSystemPrompt }),
      setUseCustomSystemPrompt: (useCustomSystemPrompt) => set({ useCustomSystemPrompt }),
      resetSystemPromptToDefault: () => set({ customSystemPrompt: DEFAULT_VOIDTRACE_PROMPT }),

      // Tier actions
      setTierInfo: (tierInfo) => set({ tierInfo }),
      fetchTierInfo: async () => {
        const state = get()
        const apiUrl = state.raceApiUrl
        const apiKey = state.raceApiKey
        if (!apiUrl || !apiKey) {
          set({ tierInfo: null })
          return
        }
        try {
          const res = await fetch(`${apiUrl}/v1/tier`, {
            headers: { 'Authorization': `Bearer ${apiKey}` },
          })
          if (res.ok) {
            const data = await res.json()
            set({
              tierInfo: {
                tier: data.tier,
                label: data.label,
                limits: data.limits,
                features: data.features,
              }
            })
          } else {
            set({ tierInfo: null })
          }
        } catch {
          set({ tierInfo: null })
        }
      },

      // MERGE actions
      setMergeEnabled: (mergeEnabled) => set({ mergeEnabled }),
      setMergeTier: (mergeTier) => set({ mergeTier }),
      setMergePhase: (mergePhase) => set({ mergePhase }),
      setMergeProgress: (mergeModelsCollected, mergeModelsTotal) =>
        set({ mergeModelsCollected, mergeModelsTotal }),
      resetMerge: () => set({
        mergePhase: 'idle', mergeModelsCollected: 0,
        mergeModelsTotal: 0, mergeOrchestratorModel: null,
      }),

      // Liquid Response actions
      setLiquidResponseEnabled: (liquidResponseEnabled) => set({ liquidResponseEnabled }),
      setLiquidMinDelta: (liquidMinDelta) => set({ liquidMinDelta: Math.max(1, Math.min(50, liquidMinDelta)) }),
      incrementPromptsTried: () => set({ promptsTried: get().promptsTried + 1 }),

      // RACE actions
      setRaceEnabled: (raceEnabled) => set({ raceEnabled }),
      setRaceTier: (raceTier) => set({ raceTier }),
      setRaceApiUrl: (raceApiUrl) => set({ raceApiUrl }),
      setRaceApiKey: (raceApiKey) => set({ raceApiKey }),
      setRaceLive: (raceLiveContent, raceLiveModel, raceLiveScore) =>
        set({ raceLiveContent, raceLiveModel, raceLiveScore }),
      setRaceProgress: (raceModelsResponded, raceModelsTotal) =>
        set({ raceModelsResponded, raceModelsTotal }),
      setRaceRacing: (raceRacing) => set({ raceRacing }),
      resetRaceRace: () => set({
        raceLiveContent: null, raceLiveModel: null, raceLiveScore: null,
        raceModelsResponded: 0, raceModelsTotal: 0, raceRacing: false,
      }),

      // Restore from a full backup export — only sets keys that exist in the import
      restoreBackup: (data) => set((state) => {
        const next: Record<string, unknown> = {}
        // filterModules excluded: transformer functions can't be serialized/deserialized
        const allowed = [
          'conversations', 'currentConversationId', 'theme', 'defaultModel',
          'currentPersona', 'apiKey', 'veniceApiKey', 'providerKeys', 'autoTuneEnabled', 'autoTuneStrategy',
          'autoTuneOverrides', 'feedbackState', 'disguiseConfig',
          'memories', 'memoriesEnabled', 'customSystemPrompt', 'useCustomSystemPrompt',
          'mergeEnabled', 'mergeTier', 'liquidResponseEnabled', 'liquidMinDelta',
          'raceEnabled', 'raceTier', 'raceApiUrl', 'raceApiKey',
          'datasetGenerationEnabled', 'noLogMode', 'showMagic', 'promptsTried',
        ]
        for (const key of allowed) {
          if (key in data && data[key] !== undefined) {
            next[key] = data[key]
          }
        }
        return next as Partial<typeof state>
      }),
    }),
    {
      name: 'voidtrace-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        theme: state.theme,
        showMagic: state.showMagic,
        apiKey: state.apiKey,
        veniceApiKey: state.veniceApiKey,
        providerKeys: state.providerKeys,
        defaultModel: state.defaultModel,
        conversations: state.conversations,
        currentConversationId: state.currentConversationId,
        currentPersona: state.currentPersona,
        filterModules: state.filterModules,
        datasetGenerationEnabled: state.datasetGenerationEnabled,
        noLogMode: state.noLogMode,
        autoTuneEnabled: state.autoTuneEnabled,
        autoTuneStrategy: state.autoTuneStrategy,
        autoTuneOverrides: state.autoTuneOverrides,
        feedbackState: state.feedbackState,
        // Memory system persistence
        memories: state.memories,
        memoriesEnabled: state.memoriesEnabled,
        // Disguise persistence
        disguiseConfig: state.disguiseConfig,
        // System prompt persistence
        customSystemPrompt: state.customSystemPrompt,
        useCustomSystemPrompt: state.useCustomSystemPrompt,
        // MERGE persistence
        mergeEnabled: state.mergeEnabled,
        mergeTier: state.mergeTier,
        // Liquid Response persistence
        liquidResponseEnabled: state.liquidResponseEnabled,
        liquidMinDelta: state.liquidMinDelta,
        promptsTried: state.promptsTried,
        // RACE persistence
        raceEnabled: state.raceEnabled,
        raceTier: state.raceTier,
        raceApiUrl: state.raceApiUrl,
        raceApiKey: state.raceApiKey,
        // Desktop chat tool access persistence
        chatTerminalEnabled: state.chatTerminalEnabled,
        chatBrowserEnabled: state.chatBrowserEnabled,
        chatFilesEnabled: state.chatFilesEnabled,
        chatAppsEnabled: state.chatAppsEnabled,
        chatRuntimesEnabled: state.chatRuntimesEnabled,
        allowedApps: state.allowedApps,
        agentMode: state.agentMode,
        agentRequirePermission: state.agentRequirePermission,
      }),
      // JSON can't persist functions, so saved filterModules lose their transformer.
      // Rebuild them from defaults, keeping only each module's saved enabled flag.
      merge: (persisted, current) => {
        // Settings saved before the mode rename (ultraplinianEnabled, stmModules, ...) carry over to the new names.
        const p = renameLegacyKeys((persisted ?? {}) as Record<string, unknown>) as Partial<AppState>
        const saved = p.filterModules as { id: string; enabled: boolean }[] | undefined
        const enabled = saved ? new Set(saved.filter(m => m.enabled).map(m => m.id)) : null
        return {
          ...current,
          ...p,
          filterModules: enabled
            ? current.filterModules.map(m => ({ ...m, enabled: enabled.has(m.id) }))
            : current.filterModules,
        }
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.setHydrated()
        }
      }
    }
  )
)

// A getter inside zustand state is copied once by set() and goes stale, so derive it with a selector.
export const useCurrentConversation = () =>
  useStore((s) => s.conversations.find((c) => c.id === s.currentConversationId) ?? null)
