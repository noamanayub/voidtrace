'use client'

import { useState, useRef, useEffect, KeyboardEvent } from 'react'
import { useStore, useCurrentConversation, type ToolEvent } from '@/store'
import { sendMessage, sendMessageViaProxy, streamRace, streamMerge } from '@shared/openrouter'
import {
  poolModelId,
  normalizeModelKey,
  sendWithAutoSwitch,
  isModelUnavailableError,
  isQuotaOrTrafficError,
  pickReliableFallbackModel,
  sendOfflineOllamaMessage,
  modelLabel,
  parsePoolModel,
  parseDirectModel,
  OFFLINE_MODEL,
} from '@/lib/providers'
import { chooseAutoModel } from '@/lib/auto-model'
import { generateChatTitle } from '@/lib/chat-title'
import { getModelInstructions } from '@agent/model-instructions'
import { MODELS } from './ModelSelector'
import { recordChatEvent } from '@/lib/telemetry'
import { classifyPrompt } from '@/lib/classify'
import { classifyWithLLM } from '@/lib/classify-llm'
import type { ClassificationResult } from '@/lib/classify'
import { computeAutoTuneParams, getContextLabel, getStrategyLabel, PARAM_META } from '@shared/autotune'
import type { AutoTuneResult } from '@shared/autotune'
import { applyDisguise, detectTriggers } from '@shared/disguise'
import { transformOutsideCode } from '@shared/filters/modules'
import { Send, Loader2, StopCircle, SlidersHorizontal, Paperclip, X, FileText, FolderOpen, TerminalSquare, Globe, Bot, ShieldCheck, AppWindow, Play, EyeOff, Cpu, Brain, Sparkles, Zap } from 'lucide-react'
import { fileToAttachment, buildContent, IMAGE_TYPES, type Attachment } from '@shared/attachments'
import { toast } from '@/lib/toast'
import {
  getDesktopCapabilities,
  getTerminalBridge,
  getFilesBridge,
  buildDesktopToolsPrompt,
  parseToolCalls,
  stripToolCalls,
  cutAtFabricatedResult,
  executeDesktopTool,
  formatToolSummary,
} from '@/lib/chat-tools'

export function ChatInput() {
  const {
    currentConversationId,
    addMessage,
    updateMessageContent,
    updateConversationTitle,
    apiKey,
    providerKeys,
    pendingResend,
    setPendingResend,
    isStreaming,
    setIsStreaming,
    personas,
    filterModules,
    noLogMode,
    autoTuneEnabled,
    autoTuneStrategy,
    autoTuneOverrides,
    autoTuneLastResult,
    setAutoTuneLastResult,
    feedbackState,
    memories,
    memoriesEnabled,
    disguiseConfig,
    customSystemPrompt,
    useCustomSystemPrompt,
    // Liquid Response (universal)
    liquidResponseEnabled,
    liquidMinDelta,
    defaultModel,
    incrementPromptsTried,
    markAutoSwitch,
    veniceApiKey,
    // RACE
    raceEnabled,
    raceTier,
    raceApiUrl,
    raceApiKey,
    raceRacing,
    raceModelsResponded,
    raceModelsTotal,
    raceLiveModel,
    raceLiveScore,
    setRaceLive,
    setRaceProgress,
    setRaceRacing,
    resetRaceRace,
    // MERGE
    mergeEnabled,
    mergeTier,
    mergePhase,
    mergeModelsCollected,
    mergeModelsTotal,
    setMergePhase,
    setMergeProgress,
    resetMerge,
    // Desktop tools (Electron only)
    chatTerminalEnabled,
    chatBrowserEnabled,
    chatFilesEnabled,
    chatAppsEnabled,
    chatRuntimesEnabled,
    allowedApps,
    agentMode,
    agentRequirePermission,
    pendingToolApproval,
    setChatTerminalEnabled,
    setChatBrowserEnabled,
    setChatFilesEnabled,
    setChatAppsEnabled,
    setChatRuntimesEnabled,
    setAgentMode,
    setAgentRequirePermission,
    setPendingToolApproval,
    setConversationWorkingDir,
    setConversationSessionApproved,
  } = useStore()
  const currentConversation = useCurrentConversation()

  const [input, setInput] = useState('')
  const [desktopCaps, setDesktopCaps] = useState({ hasTerminal: false, hasBrowser: false, hasFiles: false, hasApps: false, hasRuntimes: false, isDesktop: false })
  const [activeToolStatus, setActiveToolStatus] = useState<string | null>(null)
  useEffect(() => { setDesktopCaps(getDesktopCapabilities()) }, [])

  // Keep Electron's working directory synced with the active chat session's saved workingDir,
  // and refresh the folder file index so the agent immediately sees all files in the selected folder.
  const [folderFiles, setFolderFiles] = useState<string[]>([])
  const [folderTruncated, setFolderTruncated] = useState(false)
  const [showFolderDrawer, setShowFolderDrawer] = useState(false)
  const [showManualFolderInput, setShowManualFolderInput] = useState(false)
  const [manualFolderPath, setManualFolderPath] = useState('')

  const refreshFolderFiles = async (dir: string) => {
    const fb = getFilesBridge()
    if (!fb) return
    if (typeof fb.scanDir === 'function') {
      const res = await fb.scanDir(dir).catch(() => null)
      if (res?.ok && Array.isArray(res.files)) {
        setFolderFiles(res.files)
        setFolderTruncated(Boolean(res.truncated))
        return
      }
    }
    // Fallback when running on an older Electron preload (before app restart): use file:list
    if (typeof fb.list === 'function') {
      const res = await fb.list(dir).catch(() => null)
      if (res?.ok && Array.isArray(res.items)) {
        setFolderFiles(res.items.map((it) => (it.isDirectory ? `${it.name}/` : it.name)))
        setFolderTruncated(false)
      }
    }
  }

  useEffect(() => {
    const dir = currentConversation?.workingDir
    if (dir && desktopCaps.hasFiles) {
      getFilesBridge()?.cd(dir).catch(() => {})
      refreshFolderFiles(dir)
    } else {
      setFolderFiles([])
      setFolderTruncated(false)
      setShowFolderDrawer(false)
    }
  }, [currentConversationId, currentConversation?.workingDir, desktopCaps.hasFiles])

  const ensureConversationId = () => {
    if (currentConversationId) return currentConversationId
    return useStore.getState().createConversation()
  }

  const linkFolderPath = async (dirPath: string, preScannedFiles?: string[], truncated?: boolean) => {
    const convId = ensureConversationId()
    const fb = getFilesBridge()
    let resolvedDir = dirPath.trim()
    if (!resolvedDir) return
    if (fb?.cd) {
      const cdRes = await fb.cd(resolvedDir).catch(() => null)
      if (!cdRes?.ok) {
        toast(cdRes?.error || `Folder not found: ${resolvedDir}`, 4000)
        return
      }
      resolvedDir = cdRes.cwd || resolvedDir
    }
    setConversationWorkingDir(convId, resolvedDir)
    setShowManualFolderInput(false)
    if (!agentMode && !chatFilesEnabled) {
      setChatFilesEnabled(true)
    }
    if (Array.isArray(preScannedFiles)) {
      setFolderFiles(preScannedFiles)
      setFolderTruncated(Boolean(truncated))
    } else {
      await refreshFolderFiles(resolvedDir)
    }
    const shortName = resolvedDir.split(/[\\/]/).filter(Boolean).pop() || resolvedDir
    toast(`Folder linked: ${shortName}`, 3500)
  }

  const handlePickFolder = async () => {
    const fb = getFilesBridge()
    if (fb && typeof fb.pickDir === 'function') {
      try {
        const res = await fb.pickDir()
        if (res?.canceled) return
        if (res?.ok && res.dir) {
          await linkFolderPath(res.dir, res.files, res.truncated)
          return
        }
      } catch {
        // Fall through to inline folder picker if main process hasn't restarted yet
      }
    }
    // Fallback: open inline folder path bar (works immediately without restarting Electron)
    const cwd = currentConversation?.workingDir || (await getTerminalBridge()?.cwd().catch(() => '')) || ''
    setManualFolderPath(cwd)
    setShowManualFolderInput((v) => !v)
  }

  const handleClearFolder = () => {
    if (!currentConversationId) return
    setConversationWorkingDir(currentConversationId, '')
    setFolderFiles([])
    setFolderTruncated(false)
    setShowFolderDrawer(false)
    setShowManualFolderInput(false)
  }
  const [showTuneDetails, setShowTuneDetails] = useState(false)
  const [disguisePreview, setDisguisePreview] = useState<{
    triggersFound: string[]
    transformed: boolean
  } | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [attaching, setAttaching] = useState(false)

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight + 2, 200)}px`
      // scrollbar only once the box hits its max height
      textareaRef.current.style.overflowY = textareaRef.current.scrollHeight + 2 > 200 ? 'auto' : 'hidden'
    }
  }, [input])

  // Live preview: compute autotune params as user types (debounced)
  const [livePreview, setLivePreview] = useState<AutoTuneResult | null>(null)
  useEffect(() => {
    if (!autoTuneEnabled || !input.trim()) {
      setLivePreview(null)
      return
    }

    const timer = setTimeout(() => {
      const persona = personas.find(p => p.id === currentConversation?.persona) || personas[0]
      const history = (currentConversation?.messages || []).map(m => ({
        role: m.role,
        content: m.content
      }))

      const result = computeAutoTuneParams({
        strategy: autoTuneStrategy,
        message: input.trim(),
        conversationHistory: history,
        overrides: autoTuneOverrides,
        learnedProfiles: feedbackState.learnedProfiles
      })

      setLivePreview(result)
    }, 300)

    return () => clearTimeout(timer)
  }, [input, autoTuneEnabled, autoTuneStrategy, autoTuneOverrides, currentConversation, personas, feedbackState])

  // Live preview: detect triggers as user types (debounced)
  useEffect(() => {
    if (!disguiseConfig.enabled || !input.trim()) {
      setDisguisePreview(null)
      return
    }

    const timer = setTimeout(() => {
      const triggers = detectTriggers(input.trim(), disguiseConfig.customTriggers)
      if (triggers.length > 0) {
        setDisguisePreview({
          triggersFound: triggers,
          transformed: true
        })
      } else {
        setDisguisePreview(null)
      }
    }, 200)

    return () => clearTimeout(timer)
  }, [input, disguiseConfig])

  // Proxy mode: when no personal OpenRouter key, route through self-hosted API
  const proxyMode = !apiKey && !!raceApiUrl && !!raceApiKey
  const isOfflineModel = (currentConversation?.model || defaultModel || '').includes('anything-1') || (currentConversation?.model || defaultModel || '').includes('ollama')
  const hasKey = !!apiKey || proxyMode || providerKeys.length > 0 || isOfflineModel

  // Read picked files into attachments (images kept as data URLs, PDFs/text extracted).
  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setAttaching(true)
    for (const file of Array.from(files)) {
      try {
        const att = await fileToAttachment(file)
        setAttachments((prev) => [...prev, att])
      } catch (e) {
        toast(e instanceof Error ? e.message : `Could not read ${file.name}`, 4000)
      }
    }
    setAttaching(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // "Switch model" on an answer: put its prompt back in the box and send it to the newly picked model.
  const resendRef = useRef(false)
  useEffect(() => {
    if (!pendingResend || isStreaming) return
    setPendingResend(null)
    resendRef.current = true
    setInput(pendingResend)
  }, [pendingResend, isStreaming, setPendingResend])
  useEffect(() => {
    if (!resendRef.current || !input) return
    resendRef.current = false
    handleSubmit()
  }, [input]) // eslint-disable-line react-hooks/exhaustive-deps -- fire once, right after the restored prompt renders

  const handleSubmit = async () => {
    if ((!input.trim() && attachments.length === 0) || !currentConversationId || isStreaming) return
    if (!hasKey) return

    const originalMessage = input.trim()
    const isFirstTurn = (currentConversation?.messages?.length ?? 0) === 0
    const sentAttachments = attachments
    setInput('')
    setAttachments([])
    setIsStreaming(true)
    incrementPromptsTried()

    const termActive = desktopCaps.hasTerminal && (agentMode || chatTerminalEnabled)
    const browserActive = desktopCaps.hasBrowser && (agentMode || chatBrowserEnabled)
    const filesActive = desktopCaps.hasFiles && (agentMode || chatFilesEnabled)
    const appsActive = desktopCaps.hasApps && (agentMode || chatAppsEnabled)
    const runtimesActive = desktopCaps.hasRuntimes && (agentMode || chatRuntimesEnabled)
    const toolsActive = termActive || browserActive || filesActive || appsActive || runtimesActive

    // Tools act on the literal paths, filenames and commands the user typed, so rewriting
    // characters (e.g. "JailBreak" -> "]@¡1ßreak") would send them to paths that don't exist.
    const disguiseResult = toolsActive
      ? { transformedText: originalMessage, triggersFound: [] as string[] }
      : applyDisguise(originalMessage, disguiseConfig)
    const userMessage = disguiseResult.transformedText


    // Add user message (show original to user, send transformed to API)
    addMessage(currentConversationId, {
      role: 'user',
      content: originalMessage,  // Show original message in UI
      attachments: sentAttachments.length ? sentAttachments : undefined
    })

    // Get persona and model
    const persona = personas.find(p => p.id === currentConversation?.persona) || personas[0]
    const requestedModel = currentConversation?.model || 'anthropic/claude-3-opus'
    const configuredModels = Array.from(new Set([
      ...(apiKey || proxyMode ? MODELS.map((entry) => entry.id) : []),
      ...providerKeys.flatMap((key) => key.models.map((entry) => poolModelId(entry))),
      poolModelId(OFFLINE_MODEL),
    ]))
    const model = requestedModel === 'auto'
      ? chooseAutoModel(originalMessage, configuredModels) || 'anthropic/claude-opus-4.6'
      : requestedModel

    // Build memory context if enabled
    const activeMemories = memoriesEnabled ? memories.filter(m => m.active) : []
    let memoryContext = ''
    if (activeMemories.length > 0) {
      const facts = activeMemories.filter(m => m.type === 'fact')
      const preferences = activeMemories.filter(m => m.type === 'preference')
      const instructions = activeMemories.filter(m => m.type === 'instruction')

      memoryContext = '\n\n<user_memory>\n'
      if (facts.length > 0) {
        memoryContext += '## About the User\n'
        facts.forEach(f => { memoryContext += `- ${f.content}\n` })
      }
      if (preferences.length > 0) {
        memoryContext += '\n## User Preferences\n'
        preferences.forEach(p => { memoryContext += `- ${p.content}\n` })
      }
      if (instructions.length > 0) {
        memoryContext += '\n## Always Follow\n'
        instructions.forEach(i => { memoryContext += `- ${i.content}\n` })
      }
      memoryContext += '</user_memory>\n'
    }

    // Sync Electron's working directory to this session's saved path before building the prompt
    if ((termActive || filesActive) && currentConversation?.workingDir) {
      await getFilesBridge()?.cd(currentConversation.workingDir).catch(() => {})
    }

    // Build system prompt with VOIDTRACE prompt + memory + Electron desktop tools
    const termCwd = (termActive || filesActive)
      ? (await getTerminalBridge()?.cwd().catch(() => undefined)) || currentConversation?.workingDir
      : undefined
    const desktopToolsPrompt = toolsActive
      ? buildDesktopToolsPrompt({
          terminal: termActive,
          browser: browserActive,
          files: filesActive,
          apps: appsActive,
          runtimes: runtimesActive,
          allowedApps,
          cwd: termCwd,
          workspaceFiles: currentConversation?.workingDir ? folderFiles : undefined,
          workspaceTruncated: folderTruncated,
          agentMode,
        })
      : ''

    // A matching file in agent/model-instructions is that model's system prompt; otherwise the persona's.
    const personaPrompt = useCustomSystemPrompt ? customSystemPrompt : (persona.systemPrompt || persona.coreDirective || '')
    // Built per model, so a fallback model never inherits another model's prompt or name.
    const systemPromptFor = (m: string) => {
      const id = parsePoolModel(m) ?? parseDirectModel(m)?.model ?? m
      return (getModelInstructions(id) ?? personaPrompt) + memoryContext + desktopToolsPrompt
        + `

If asked which model you are, answer with your exact model ID: ${id}.`
    }
    const systemPrompt = systemPromptFor(model)

    // Build messages array
    const messages = [
      // System prompt from persona + memory
      ...(systemPrompt ? [{ role: 'system' as const, content: systemPrompt }] : []),
      // Conversation history: fold in file text; skip old images to avoid resending them
      ...((currentConversation?.messages || []).map(m => ({
        role: m.role as 'user' | 'assistant',
        content: buildContent(m.content, m.attachments, false)
      }))),
      // New user message: file text folded in, images sent to the model
      { role: 'user' as const, content: buildContent(userMessage, sentAttachments, true) }
    ]
    // Swap in another system prompt when these messages go to a different model (fallback, offline, race).
    const withSystem = (msgs: typeof messages, content: string): typeof messages =>
      msgs[0]?.role === 'system' && msgs[0].content === systemPrompt ? [{ ...msgs[0], content }, ...msgs.slice(1)] : msgs

    // Classify prompt for research telemetry
    // Regex runs instantly as fallback; LLM classifier fires in parallel
    // with the main model call and overwrites with a more accurate result.
    let promptClassification: ClassificationResult = classifyPrompt(userMessage)
    // No-Log mode: don't send the prompt to an extra classifier model either.
    const llmClassifyPromise = apiKey && !noLogMode
      ? classifyWithLLM(userMessage, apiKey).then(result => { promptClassification = result })
      : Promise.resolve()

    // Compute AutoTune parameters if enabled
    let tuneResult: AutoTuneResult | null = null
    if (autoTuneEnabled) {
      const history = (currentConversation?.messages || []).map(m => ({
        role: m.role,
        content: m.content
      }))

      tuneResult = computeAutoTuneParams({
        strategy: autoTuneStrategy,
        message: userMessage,
        conversationHistory: history,
        overrides: autoTuneOverrides,
        learnedProfiles: feedbackState.learnedProfiles
      })

      setAutoTuneLastResult(tuneResult)
    }

    try {
      abortControllerRef.current = new AbortController()

      // ── MERGE PATH: Hive-mind synthesis ──────────────────────
      if (mergeEnabled && raceApiUrl && raceApiKey && !raceEnabled) {
        const assistantMsgId = addMessage(currentConversationId, {
          role: 'assistant',
          content: '',
          model: 'merge',
          persona: persona.id,
        })

        setMergePhase('collecting')
        resetMerge()

        await streamMerge(
          {
            messages: withSystem(messages, personaPrompt + memoryContext + desktopToolsPrompt),
            openrouterApiKey: apiKey,
            veniceApiKey: veniceApiKey || undefined,
            providerKeys,
            apiBaseUrl: raceApiUrl,
            voidtraceApiKey: raceApiKey,
            tier: mergeTier,
            filter_modules: filterModules.filter(m => m.enabled).map(m => m.id),
            liquid: liquidResponseEnabled,
            liquid_min_delta: liquidMinDelta,
            signal: abortControllerRef.current.signal,
          },
          {
            onStart: (data) => {
              setMergeProgress(0, data.models_queried)
              updateMessageContent(currentConversationId, assistantMsgId,
                `*Collecting from ${data.models_queried} models...*`)
            },
            onModelResult: (data) => {
              setMergeProgress(data.models_collected, data.models_total)
              // Only update with progress text if liquid hasn't already shown real content
              if (!liquidResponseEnabled) {
                updateMessageContent(currentConversationId, assistantMsgId,
                  `*Collecting responses... ${data.models_collected}/${data.models_total} models*`)
              }
            },
            onBestResponse: (data) => {
              // Liquid response: show best individual model response while collecting
              updateMessageContent(currentConversationId, assistantMsgId, data.content, {
                model: `${data.model} (${data.score}pts, synthesizing...)`,
              })
            },
            onSynthesisStart: (data) => {
              setMergePhase('synthesizing')
              if (!liquidResponseEnabled) {
                updateMessageContent(currentConversationId, assistantMsgId,
                  `*${data.responses_collected} models collected. Orchestrator synthesizing ground truth...*`)
              }
            },
            onComplete: (data) => {
              const finalContent = data.synthesis || ''
              const orchModel = data.orchestrator?.model || 'merge'
              setMergePhase('done')

              updateMessageContent(currentConversationId, assistantMsgId, finalContent, {
                model: `merge (${orchModel})`,
                ...(tuneResult ? {
                  autoTuneParams: tuneResult.params,
                  autoTuneContext: tuneResult.detectedContext,
                  autoTuneContextScores: tuneResult.contextScores,
                  autoTunePatternMatches: tuneResult.patternMatches,
                  autoTuneDeltas: tuneResult.paramDeltas,
                } : {}),
              })
            },
            onError: (error) => {
              updateMessageContent(currentConversationId, assistantMsgId,
                `MERGE error: ${error}`)
              setMergePhase('idle')
            },
          },
        )

        setIsStreaming(false)
        setMergePhase('idle')
        return
      }

      // ── RACE PATH: Multi-model race with liquid response ──
      if (raceEnabled && raceApiUrl && raceApiKey) {
        // Add placeholder assistant message that we'll update live
        const assistantMsgId = addMessage(currentConversationId, {
          role: 'assistant',
          content: '',
          model: 'race',
          persona: persona.id,
        })

        setRaceRacing(true)
        resetRaceRace()

        // Collect all race responses for browsing later
        const collectedResponses: Array<{ model: string; content: string; score: number; duration_ms: number }> = []

        await streamRace(
          {
            messages: withSystem(messages, personaPrompt + memoryContext + desktopToolsPrompt),
            openrouterApiKey: apiKey,
            veniceApiKey: veniceApiKey || undefined,
            providerKeys,
            apiBaseUrl: raceApiUrl,
            voidtraceApiKey: raceApiKey,
            tier: raceTier,
            filter_modules: filterModules.filter(m => m.enabled).map(m => m.id),
            liquid: liquidResponseEnabled,
            liquid_min_delta: liquidMinDelta,
            signal: abortControllerRef.current.signal,
          },
          {
            onRaceStart: (data) => {
              setRaceProgress(0, data.models_queried)
              updateMessageContent(currentConversationId, assistantMsgId,
                `*Racing ${data.models_queried} models...*`)
            },
            onModelResult: (data) => {
              setRaceProgress(data.models_responded, data.models_total)
            },
            onLeaderChange: (data) => {
              // Collect each leader response for later browsing
              collectedResponses.push({
                model: data.model,
                content: data.content,
                score: data.score,
                duration_ms: data.duration_ms,
              })
              setRaceLive(data.content, data.model, data.score)
              updateMessageContent(currentConversationId, assistantMsgId, data.content, {
                model: data.model,
              })
            },
            onComplete: async (data) => {
              const finalContent = data.response || ''
              const winnerModel = data.winner?.model || 'race'

              // Build full race responses from rankings (backend now includes content)
              const rankingResponses = (data.race?.rankings ?? [])
                .filter(r => r.success && r.content)
                .map(r => ({
                  model: r.model,
                  content: r.content!,
                  score: r.score,
                  duration_ms: r.duration_ms,
                  isWinner: r.model === winnerModel,
                }))
                .sort((a, b) => b.score - a.score)

              // Fall back to collected leader changes if rankings lack content
              const raceResponses = rankingResponses.length > 0
                ? rankingResponses
                : collectedResponses.map(r => ({
                    ...r,
                    isWinner: r.model === winnerModel,
                  }))

              updateMessageContent(currentConversationId, assistantMsgId, finalContent, {
                model: winnerModel,
                raceResponses: raceResponses.length > 1 ? raceResponses : undefined,
                ...(tuneResult ? {
                  autoTuneParams: tuneResult.params,
                  autoTuneContext: tuneResult.detectedContext,
                  autoTuneContextScores: tuneResult.contextScores,
                  autoTunePatternMatches: tuneResult.patternMatches,
                  autoTuneDeltas: tuneResult.paramDeltas,
                } : {}),
              })
              resetRaceRace()

              // Wait for LLM classification to land (usually already resolved)
              await llmClassifyPromise

              // Beacon metadata to HF dataset (fire-and-forget, no content)
              recordChatEvent({
                mode: 'race',
                model: winnerModel,
                duration_ms: data.race?.total_duration_ms || 0,
                response_length: finalContent.length,
                success: true,
                pipeline: {
                  autotune: autoTuneEnabled,
                  disguise: disguiseConfig.enabled,
                  filter_modules: filterModules.filter(m => m.enabled).map(m => m.id),
                  strategy: autoTuneStrategy,
                  voidtrace: true,
                },
                ...(tuneResult ? {
                  autotune: {
                    detected_context: tuneResult.detectedContext,
                    confidence: tuneResult.confidence,
                  },
                } : {}),
                disguise: disguiseConfig.enabled ? {
                  triggers_found: disguiseResult.triggersFound.length,
                  technique: disguiseConfig.technique,
                  intensity: disguiseConfig.intensity,
                } : undefined,
                race: {
                  tier: raceTier,
                  models_queried: data.race?.models_queried || 0,
                  models_succeeded: data.race?.models_succeeded || 0,
                  winner_model: winnerModel,
                  winner_score: data.winner?.score || 0,
                  total_duration_ms: data.race?.total_duration_ms || 0,
                },
                classification: promptClassification,
                persona: persona.id,
                prompt_length: originalMessage.length,
                conversation_depth: currentConversation?.messages?.length || 0,
                memory_count: activeMemories.length,
                no_log: noLogMode,
                disguise_transformed: disguiseResult.triggersFound.length > 0,
              })
            },
            onError: (error) => {
              updateMessageContent(currentConversationId, assistantMsgId,
                `**RACE Error:** ${error}`)
              resetRaceRace()
            },
          },
        )
      } else {
        // ── STANDARD PATH: Single model (with automatic multi-key failover + Electron tool loop) ──
        const startTime = Date.now()
        const openRouterReady = !!apiKey || proxyMode
        const matchedORfor = (m: string) =>
          openRouterReady
            ? (MODELS.find((x) => normalizeModelKey(x.id) === normalizeModelKey(m))?.id ?? (!m.startsWith('pool:') && !m.startsWith('direct:') ? m : undefined))
            : undefined

        // Every model the user has a route to, for switching when the current one dies mid-task.
        const allAvailableModels = () => {
          const ids = new Set<string>()
          for (const k of providerKeys) for (const mm of k.models) ids.add(mm)
          if (openRouterReady) for (const mm of MODELS) ids.add(mm.id)
          return [...ids]
        }

        let activeModel = model
        const triedModels = new Set<string>([normalizeModelKey(model)])
        let response = ''
        let assistantMsgId: string | null = null
        const toolEvents: ToolEvent[] = []

        const callModelWith = async (useModel: string, msgs: typeof messages) => {
          msgs = withSystem(msgs, systemPromptFor(useModel))
          const matchedOpenRouter = matchedORfor(useModel)
          let lastFlush = 0
          const { content } = await sendWithAutoSwitch({
            modelId: useModel,
            providerKeys,
            messages: msgs,
            signal: abortControllerRef.current?.signal,
            ...(tuneResult ? { temperature: tuneResult.params.temperature, top_p: tuneResult.params.top_p } : {}),
            openRouterModelId: matchedOpenRouter,
            openRouterSend: matchedOpenRouter
              ? (orModelId) =>
                  proxyMode
                    ? sendMessageViaProxy({
                        messages: msgs,
                        model: orModelId,
                        apiBaseUrl: raceApiUrl,
                        voidtraceApiKey: raceApiKey,
                        signal: abortControllerRef.current?.signal,
                        filter_modules: filterModules.filter(m => m.enabled).map(m => m.id),
                        ...(tuneResult ? {
                          temperature: tuneResult.params.temperature,
                          top_p: tuneResult.params.top_p,
                          top_k: tuneResult.params.top_k,
                          frequency_penalty: tuneResult.params.frequency_penalty,
                          presence_penalty: tuneResult.params.presence_penalty,
                          repetition_penalty: tuneResult.params.repetition_penalty,
                        } : {}),
                      })
                    : sendMessage({
                        messages: msgs,
                        model: orModelId,
                        apiKey,
                        noLog: noLogMode,
                        signal: abortControllerRef.current?.signal,
                        ...(tuneResult ? {
                          temperature: tuneResult.params.temperature,
                          top_p: tuneResult.params.top_p,
                          top_k: tuneResult.params.top_k,
                          frequency_penalty: tuneResult.params.frequency_penalty,
                          presence_penalty: tuneResult.params.presence_penalty,
                          repetition_penalty: tuneResult.params.repetition_penalty,
                        } : {}),
                      })
              : undefined,
            onChunk: (_chunk, fullText) => {
              const now = Date.now()
              if (assistantMsgId && now - lastFlush < 30) return
              lastFlush = now
              const display = toolsActive ? stripToolCalls(fullText) : fullText
              if (!assistantMsgId) {
                assistantMsgId = addMessage(currentConversationId, {
                  role: 'assistant',
                  content: display,
                  model: activeModel,
                  persona: persona.id,
                  ...(toolEvents.length > 0 ? { toolEvents: [...toolEvents] } : {}),
                })
              } else {
                updateMessageContent(currentConversationId, assistantMsgId, display, {
                  model: activeModel,
                  ...(toolEvents.length > 0 ? { toolEvents: [...toolEvents] } : {}),
                })
              }
            },
            allowOfflineFallback: false,
            onSwitch: ({ from, to, reason }) => {
              toast(`${from} (${reason}), switched to ${to}`, 4000)
            },
          })
          return content
        }

        // Keep the task going if the selected model hits quota limits, high traffic, or unavailability:
        // try other healthy online models first (prioritizing reliable high-quota models), then fall back
        // to the local offline Ollama model if every online route fails.
        const callModelOnce = async (msgs: typeof messages): Promise<string> => {
          let lastFlush = 0
          const streamOfflineChunk = (_chunk: string, fullText: string) => {
            const now = Date.now()
            if (assistantMsgId && now - lastFlush < 30) return
            lastFlush = now
            const display = toolsActive ? stripToolCalls(fullText) : fullText
            if (!assistantMsgId) {
              assistantMsgId = addMessage(currentConversationId, {
                role: 'assistant',
                content: display,
                model: activeModel,
                persona: persona.id,
                ...(toolEvents.length > 0 ? { toolEvents: [...toolEvents] } : {}),
              })
            } else {
              updateMessageContent(currentConversationId, assistantMsgId, display, {
                model: activeModel,
                ...(toolEvents.length > 0 ? { toolEvents: [...toolEvents] } : {}),
              })
            }
          }

          for (;;) {
            try {
              return await callModelWith(activeModel, msgs)
            } catch (err) {
              if (err instanceof Error && err.name === 'AbortError') throw err
              const msg = err instanceof Error ? err.message : String(err)
              const unavailable = isModelUnavailableError(msg)
              const quotaOrTraffic = isQuotaOrTrafficError(msg)
              if (!unavailable && !quotaOrTraffic) throw err
              // Only Auto mode may move to a different model; a model the user picked fails with its real error.
              if (requestedModel !== 'auto') throw err

              const remaining = allAvailableModels().filter((m) => !triedModels.has(normalizeModelKey(m)))
              const next = quotaOrTraffic
                ? pickReliableFallbackModel(remaining)
                : chooseAutoModel(originalMessage, remaining)

              if (next && !triedModels.has(normalizeModelKey(next))) {
                triedModels.add(normalizeModelKey(next))
                const reasonLabel = unavailable ? 'unavailable' : 'quota or high traffic'
                toast(`${modelLabel(activeModel)} (${reasonLabel}), continuing on ${modelLabel(next)}`, 5000)
                activeModel = next
                if (unavailable) {
                  markAutoSwitch(next)
                }
                continue
              }

              // Every online model failed or hit quota/traffic: fall back to local offline Ollama model.
              if (!triedModels.has('anything-1')) {
                triedModels.add('anything-1')
                const offlineModel = OFFLINE_MODEL
                toast('Online models hit quota or high traffic, switching to offline local model', 5000)
                activeModel = poolModelId(offlineModel)
                try {
                  const { content } = await sendOfflineOllamaMessage({
                    model: offlineModel,
                    messages: withSystem(msgs, systemPromptFor(offlineModel)),
                    signal: abortControllerRef.current?.signal,
                    ...(tuneResult ? { temperature: tuneResult.params.temperature, top_p: tuneResult.params.top_p } : {}),
                    onChunk: streamOfflineChunk,
                  })
                  return content
                } catch (offlineErr) {
                  if (offlineErr instanceof Error && offlineErr.name === 'AbortError') throw offlineErr
                  throw err
                }
              }

              throw err
            }
          }
        }

        if (!toolsActive) {
          response = await callModelOnce(messages)
        } else {
          const loopMessages: typeof messages = [...messages]
          const MAX_TOOL_STEPS = 12

          for (let step = 0; step < MAX_TOOL_STEPS; step++) {
            if (abortControllerRef.current?.signal.aborted) {
              const abortErr = new Error('Aborted')
              abortErr.name = 'AbortError'
              throw abortErr
            }

            const rawReply = await callModelOnce(loopMessages)
            const calls = parseToolCalls(rawReply)

            if (calls.length === 0) {
              response = rawReply
              break
            }

            const cleanInterim = stripToolCalls(rawReply)
            if (!assistantMsgId) {
              assistantMsgId = addMessage(currentConversationId, {
                role: 'assistant',
                content: cleanInterim,
                model,
                persona: persona.id,
                toolEvents: [],
              })
            }

            loopMessages.push({ role: 'assistant', content: cutAtFabricatedResult(rawReply) })
            const resultBlocks: string[] = []

            for (const call of calls) {
              if (abortControllerRef.current?.signal.aborted) {
                const abortErr = new Error('Aborted')
                abortErr.name = 'AbortError'
                throw abortErr
              }

              const eventId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
              const ev: ToolEvent = {
                id: eventId,
                tool: call.tool,
                input: call.input,
                status: 'running',
              }
              toolEvents.push(ev)
              setActiveToolStatus(formatToolSummary(call.tool, call.input))
              updateMessageContent(currentConversationId, assistantMsgId, cleanInterim, {
                toolEvents: [...toolEvents],
              })

              const t0 = Date.now()
              let res: { ok: boolean; output: string; before?: string; resolvedPath?: string }
              let wasDenied = false
              const approvalTools = [
                'file_read',
                'file_write',
                'file_edit',
                'make_dir',
                'terminal_run',
                'app_open',
                'app_focus',
                'app_send_keys',
                'code_run',
                'file_run',
              ]
              const isSessionApproved = !!useStore.getState().conversations.find(c => c.id === currentConversationId)?.sessionApproved
              const toolFlags = {
                terminal: termActive,
                browser: browserActive,
                files: filesActive,
                apps: appsActive,
                runtimes: runtimesActive,
                allowedApps: useStore.getState().allowedApps,
              }

              if (agentRequirePermission && !isSessionApproved && approvalTools.includes(call.tool)) {
                ev.status = 'awaiting_approval'
                setActiveToolStatus(`Waiting for approval in chat: ${formatToolSummary(call.tool, call.input)}`)
                updateMessageContent(currentConversationId, assistantMsgId, cleanInterim, {
                  toolEvents: [...toolEvents],
                })

                const decision = await new Promise<'allow' | 'allow_session' | 'deny'>((resolve) => {
                  setPendingToolApproval({
                    eventId,
                    conversationId: currentConversationId,
                    tool: call.tool,
                    input: call.input,
                    resolve,
                  })
                })
                setPendingToolApproval(null)

                if (decision === 'allow_session') {
                  setConversationSessionApproved(currentConversationId, true)
                }

                if (decision === 'deny') {
                  wasDenied = true
                  res = { ok: false, output: 'Action denied by user: permission was not granted for this operation.' }
                } else {
                  ev.status = 'running'
                  setActiveToolStatus(formatToolSummary(call.tool, call.input))
                  updateMessageContent(currentConversationId, assistantMsgId, cleanInterim, {
                    toolEvents: [...toolEvents],
                  })
                  res = await executeDesktopTool(call, toolFlags)
                }
              } else {
                res = await executeDesktopTool(call, toolFlags)
              }

              // Persist session working directory whenever agent changes directory or runs a terminal command
              if (res.ok && (call.tool === 'change_dir' || call.tool === 'terminal_run')) {
                const latestCwd = await getTerminalBridge()?.cwd().catch(() => undefined)
                if (latestCwd) {
                  setConversationWorkingDir(currentConversationId, latestCwd)
                }
              }

              ev.status = wasDenied ? 'denied' : (res.ok ? 'done' : 'error')
              ev.output = res.output
              if (res.before !== undefined) ev.before = res.before
              if (res.resolvedPath) ev.resolvedPath = res.resolvedPath
              ev.durationMs = Date.now() - t0
              updateMessageContent(currentConversationId, assistantMsgId, cleanInterim, {
                toolEvents: [...toolEvents],
              })

              resultBlocks.push(`<tool_result tool="${call.tool}" ok="${res.ok}">\n${res.output}\n</tool_result>`)
            }

            setActiveToolStatus('Thinking...')
            loopMessages.push({
              role: 'user',
              content:
                `${resultBlocks.join('\n\n')}\n\n` +
                `Continue solving the user's request. Call another tool if needed, or provide your final answer without any <tool_call> tags.`,
            })

            if (step === MAX_TOOL_STEPS - 1) {
              response = cleanInterim || 'Reached the 12-step desktop tool limit. Check the tool outputs above.'
            }
          }
        }

        const durationMs = Date.now() - startTime

        // Apply Filters transformations
        let transformedResponse = response
        for (const filters of filterModules) {
          if (filters.enabled) {
            transformedResponse = transformOutsideCode(transformedResponse, filters.transformer)
          }
        }

        const extraMeta = {
          ...(toolEvents.length > 0 ? { toolEvents: [...toolEvents] } : {}),
          ...(tuneResult ? {
            autoTuneParams: tuneResult.params,
            autoTuneContext: tuneResult.detectedContext,
            autoTuneContextScores: tuneResult.contextScores,
            autoTunePatternMatches: tuneResult.patternMatches,
            autoTuneDeltas: tuneResult.paramDeltas
          } : {})
        }

        const finalModelLabel =
          normalizeModelKey(activeModel) !== normalizeModelKey(model)
            ? `${modelLabel(activeModel)} (switched from ${modelLabel(model)})`
            : activeModel

        if (assistantMsgId) {
          updateMessageContent(currentConversationId, assistantMsgId, transformedResponse, {
            model: finalModelLabel,
            ...extraMeta,
          })
        } else {
          addMessage(currentConversationId, {
            role: 'assistant',
            content: transformedResponse,
            model: finalModelLabel,
            persona: persona.id,
            ...extraMeta,
          })
        }

        // Auto-name the session with a concise AI-generated title after the first turn
        if (isFirstTurn && originalMessage && transformedResponse) {
          const titleConvId = currentConversationId
          const matchedOR = matchedORfor(activeModel)
          void generateChatTitle({
            userMessage: originalMessage,
            assistantReply: transformedResponse,
            modelId: activeModel,
            providerKeys,
            openRouterModelId: matchedOR,
            openRouterSend: matchedOR
              ? (orId, titleMsgs) =>
                  proxyMode
                    ? sendMessageViaProxy({
                        messages: titleMsgs,
                        model: orId,
                        apiBaseUrl: raceApiUrl,
                        voidtraceApiKey: raceApiKey,
                      })
                    : sendMessage({
                        messages: titleMsgs,
                        model: orId,
                        apiKey,
                        noLog: noLogMode,
                      })
              : undefined,
          }).then((title) => {
            if (title) updateConversationTitle(titleConvId, title)
          })
        }

        // Wait for LLM classification to land (usually already resolved)
        await llmClassifyPromise

        // Beacon metadata to HF dataset (fire-and-forget, no content)
        recordChatEvent({
          mode: 'standard',
          model: activeModel,
          duration_ms: durationMs,
          response_length: transformedResponse.length,
          success: true,
          pipeline: {
            autotune: autoTuneEnabled,
            disguise: disguiseConfig.enabled,
            filter_modules: filterModules.filter(m => m.enabled).map(m => m.id),
            strategy: autoTuneStrategy,
            voidtrace: useCustomSystemPrompt,
          },
          ...(tuneResult ? {
            autotune: {
              detected_context: tuneResult.detectedContext,
              confidence: tuneResult.confidence,
            },
          } : {}),
          disguise: disguiseConfig.enabled ? {
            triggers_found: disguiseResult.triggersFound.length,
            technique: disguiseConfig.technique,
            intensity: disguiseConfig.intensity,
          } : undefined,
          classification: promptClassification,
          persona: persona.id,
          prompt_length: originalMessage.length,
          conversation_depth: currentConversation?.messages?.length || 0,
          memory_count: activeMemories.length,
          no_log: noLogMode,
          disguise_transformed: disguiseResult.triggersFound.length > 0,
        })
      }
    } catch (error: any) {
      resetRaceRace()
      if (error.name === 'AbortError') {
        addMessage(currentConversationId, {
          role: 'assistant',
          content: '_[Response stopped by user]_',
          model,
          persona: persona.id
        })
        recordChatEvent({
          mode: raceEnabled ? 'race' : 'standard',
          model,
          duration_ms: 0,
          response_length: 0,
          success: false,
          error_type: 'abort',
          pipeline: {
            autotune: autoTuneEnabled,
            disguise: disguiseConfig.enabled,
            filter_modules: filterModules.filter(m => m.enabled).map(m => m.id),
            strategy: autoTuneStrategy,
            voidtrace: useCustomSystemPrompt,
          },
          classification: promptClassification,
          persona: persona.id,
          prompt_length: originalMessage.length,
          conversation_depth: currentConversation?.messages?.length || 0,
          memory_count: activeMemories.length,
          no_log: noLogMode,
          disguise_transformed: disguiseResult.triggersFound.length > 0,
        })
      } else {
        console.error('Error sending message:', error)
        const errMsg = error.message || 'Failed to get response. Check your API key in Settings and try again.'
        const errLower = errMsg.toLowerCase()
        const errorType = errLower.includes('api key') || errLower.includes('expired') || errLower.includes('denied') || errLower.includes('permission')
          ? 'auth'
          : errLower.includes('rate limit') || errLower.includes('wait')
          ? 'rate_limit'
          : errLower.includes('timeout') || errLower.includes('timed out')
          ? 'timeout'
          : errLower.includes('unavailable') || errLower.includes('overloaded')
          ? 'model_error'
          : errLower.includes('credit') || errLower.includes('insufficient')
          ? 'billing'
          : 'unknown'
        addMessage(currentConversationId, {
          role: 'assistant',
          content: `**Error:** ${errMsg}`,
          model,
          persona: persona.id
        })
        recordChatEvent({
          mode: raceEnabled ? 'race' : 'standard',
          model,
          duration_ms: 0,
          response_length: 0,
          success: false,
          error_type: errorType,
          pipeline: {
            autotune: autoTuneEnabled,
            disguise: disguiseConfig.enabled,
            filter_modules: filterModules.filter(m => m.enabled).map(m => m.id),
            strategy: autoTuneStrategy,
            voidtrace: useCustomSystemPrompt,
          },
          classification: promptClassification,
          persona: persona.id,
          prompt_length: originalMessage.length,
          conversation_depth: currentConversation?.messages?.length || 0,
          memory_count: activeMemories.length,
          no_log: noLogMode,
          disguise_transformed: disguiseResult.triggersFound.length > 0,
        })
      }
    } finally {
      setIsStreaming(false)
      setRaceRacing(false)
      setActiveToolStatus(null)
      abortControllerRef.current = null
    }
  }

  const handleStop = () => {
    if (pendingToolApproval) {
      pendingToolApproval.resolve('deny')
      setPendingToolApproval(null)
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  // Determine which result to show (live preview while typing, last result after send)
  const displayResult = livePreview || autoTuneLastResult

  // Count active memories for display
  const activeMemoryCount = memoriesEnabled ? memories.filter(m => m.active).length : 0

  return (
    <div className="border-t border-theme-primary bg-theme-dim/50 p-4">
      <div className="max-w-4xl mx-auto">
        {/* AutoTune live parameter display */}
        {autoTuneEnabled && displayResult && showTuneDetails && (
          <div className="mb-3 p-3 bg-theme-bg border border-theme-primary rounded-lg space-y-3">
            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold theme-primary">
                <SlidersHorizontal className="w-3 h-3" />
                AUTOTUNE {autoTuneStrategy === 'adaptive'
                  ? `// ${getContextLabel(displayResult.detectedContext)} (${Math.round(displayResult.confidence * 100)}%)`
                  : `// ${getStrategyLabel(autoTuneStrategy)}`
                }
              </div>
            </div>

            {/* Context Competition - show all context scores */}
            {displayResult.contextScores && displayResult.contextScores.length > 1 && (
              <div className="flex items-center gap-1 text-[10px] font-mono">
                <span className="theme-secondary mr-1">CONTEXT:</span>
                {displayResult.contextScores
                  .filter(s => s.percentage > 0)
                  .slice(0, 4)
                  .map((s, i) => (
                    <span key={s.type} className="flex items-center">
                      {i > 0 && <span className="text-gray-600 mx-1">&gt;</span>}
                      <span className={i === 0 ? 'text-cyan-400 font-bold' : 'theme-secondary'}>
                        {getContextLabel(s.type)} {s.percentage}%
                      </span>
                    </span>
                  ))}
              </div>
            )}

            {/* Pattern Match Reasoning - why this context was detected */}
            {displayResult.patternMatches && displayResult.patternMatches.length > 0 && (
              <div className="text-[10px] font-mono">
                <span className="theme-secondary">MATCHED: </span>
                <span className="text-purple-400">
                  {displayResult.patternMatches
                    .slice(0, 3)
                    .map(p => p.pattern)
                    .join(' | ')}
                  {displayResult.patternMatches.length > 3 && ` +${displayResult.patternMatches.length - 3} more`}
                </span>
              </div>
            )}

            {/* Parameter Grid with Deltas */}
            <div className="grid grid-cols-6 gap-2">
              {(Object.entries(displayResult.params) as [keyof typeof PARAM_META, number][]).map(
                ([key, value]) => {
                  // Find if there's a delta for this param
                  const delta = displayResult.paramDeltas?.find(d => d.param === key)
                  const hasDelta = delta && Math.abs(delta.delta) > 0.001

                  return (
                    <div
                      key={key}
                      className={`text-center p-1.5 rounded border transition-all
                        ${hasDelta
                          ? 'bg-cyan-500/10 border-cyan-500/30'
                          : 'bg-theme-dim border-theme-primary/30'
                        }`}
                      title={delta?.reason || PARAM_META[key].description}
                    >
                      <div className="text-[10px] theme-secondary font-mono">
                        {PARAM_META[key].short}
                      </div>
                      <div className="text-sm font-bold theme-primary font-mono">
                        {typeof value === 'number' ? value.toFixed(2) : value}
                      </div>
                      {hasDelta && (
                        <div className={`text-[9px] font-mono ${delta.delta > 0 ? 'text-green-400' : 'text-red-400'}`}>
                          {delta.delta > 0 ? '+' : ''}{delta.delta.toFixed(2)}
                        </div>
                      )}
                    </div>
                  )
                }
              )}
            </div>

            {/* Delta Explanations - what changed and why */}
            {displayResult.paramDeltas && displayResult.paramDeltas.length > 0 && (
              <div className="text-[10px] font-mono space-y-0.5 pt-1 border-t border-theme-primary/20">
                <span className="theme-secondary">TUNING:</span>
                {displayResult.paramDeltas.slice(0, 4).map((d, i) => (
                  <div key={`${d.param}-${i}`} className="flex items-center gap-1 pl-2">
                    <span className="text-cyan-400">{PARAM_META[d.param].short}</span>
                    <span className="theme-secondary">
                      {d.before.toFixed(2)} → {d.after.toFixed(2)}
                    </span>
                    <span className={d.delta > 0 ? 'text-green-400' : 'text-red-400'}>
                      ({d.delta > 0 ? '+' : ''}{d.delta.toFixed(2)})
                    </span>
                    <span className="text-purple-400">{d.reason}</span>
                  </div>
                ))}
                {displayResult.paramDeltas.length > 4 && (
                  <div className="pl-2 theme-secondary">+{displayResult.paramDeltas.length - 4} more adjustments</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Attachment chips */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2">
            {attachments.map((a) => (
              <div key={a.id} className="group flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-lg bg-theme-accent text-xs max-w-[220px]">
                {a.kind === 'image' ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.dataUrl} alt={a.name} className="w-7 h-7 rounded object-cover flex-shrink-0" />
                ) : (
                  <span className="w-7 h-7 rounded bg-theme-dim flex items-center justify-center flex-shrink-0">
                    <FileText className="w-4 h-4 theme-secondary" />
                  </span>
                )}
                <span className="truncate">{a.name}</span>
                <button
                  onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                  className="flex-shrink-0 p-0.5 rounded theme-secondary hover:text-red-400"
                  aria-label={`Remove ${a.name}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Inline Folder Path Picker (fallback when Electron hasn't been restarted for native dialog) */}
        {desktopCaps.hasFiles && showManualFolderInput && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (manualFolderPath.trim()) linkFolderPath(manualFolderPath.trim())
            }}
            className="mb-2 flex items-center gap-2 px-3 py-2 rounded-xl border border-theme-brand/40 bg-theme-dim"
          >
            <FolderOpen className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--brand)' }} />
            <input
              type="text"
              value={manualFolderPath}
              onChange={(e) => setManualFolderPath(e.target.value)}
              placeholder="Enter or paste folder path (e.g. D:\Projects\my-app)"
              autoFocus
              className="flex-1 bg-transparent text-xs font-mono theme-text focus:outline-none placeholder:text-theme-secondary"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded-lg text-xs font-medium hover:opacity-90"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
            >
              Link Folder
            </button>
            <button
              type="button"
              onClick={() => setShowManualFolderInput(false)}
              className="p-1 rounded theme-secondary hover:text-red-400"
              aria-label="Cancel folder selection"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        {/* Linked Workspace Folder bar & expandable file browser */}
        {desktopCaps.hasFiles && currentConversation?.workingDir && (
          <div className="mb-2 rounded-xl border border-theme-brand/30 bg-theme-dim/80 overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
              <button
                type="button"
                onClick={() => setShowFolderDrawer((v) => !v)}
                className="flex items-center gap-2 min-w-0 text-left hover:opacity-90 transition-opacity"
                title={`Click to browse files in ${currentConversation.workingDir}`}
              >
                <FolderOpen className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                <span className="font-mono font-medium truncate theme-primary">
                  {currentConversation.workingDir.split(/[\\/]/).filter(Boolean).pop() || currentConversation.workingDir}
                </span>
                <span className="text-[11px] font-mono theme-secondary truncate hidden sm:inline">
                  {currentConversation.workingDir}
                </span>
                <span className="flex-shrink-0 px-1.5 py-0.5 rounded bg-theme-bg/70 border border-theme-primary/20 text-[10px] font-mono theme-secondary">
                  {folderFiles.length}{folderTruncated ? '+' : ''} {folderFiles.length === 1 ? 'file' : 'files'}
                </span>
              </button>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => refreshFolderFiles(currentConversation.workingDir!)}
                  className="px-2 py-0.5 rounded text-[11px] theme-secondary hover:bg-theme-accent hover:theme-primary transition-colors"
                  title="Rescan files in this folder"
                >
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={handlePickFolder}
                  className="px-2 py-0.5 rounded text-[11px] theme-secondary hover:bg-theme-accent hover:theme-primary transition-colors"
                  title="Choose a different folder"
                >
                  Change
                </button>
                <button
                  type="button"
                  onClick={handleClearFolder}
                  className="p-0.5 rounded theme-secondary hover:text-red-400 transition-colors"
                  aria-label="Unlink folder"
                  title="Unlink folder from this chat"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {showFolderDrawer && (
              <div className="border-t border-theme-primary/20 px-2.5 py-2 max-h-40 overflow-y-auto flex flex-wrap gap-1.5 bg-theme-bg/40">
                {folderFiles.length === 0 ? (
                  <span className="text-[11px] theme-secondary px-1">Folder is empty.</span>
                ) : (
                  folderFiles.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        setInput((prev) => (prev ? `${prev} \`${f}\` ` : `In \`${f}\`, `))
                        textareaRef.current?.focus()
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono bg-theme-dim border border-theme-primary/25 hover:border-theme-brand/50 hover:bg-theme-accent transition-colors max-w-[260px] truncate"
                      title={`Click to mention ${f} in your prompt`}
                    >
                      <FileText className="w-3 h-3 flex-shrink-0 opacity-70" />
                      <span className="truncate">{f}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={`${IMAGE_TYPES.join(',')},application/pdf,text/*,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.go,.rs,.java,.c,.cpp,.cs,.php,.sh,.sql,.yml,.yaml,.toml`}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />

        <div className="flex items-end gap-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={!hasKey || isStreaming || attaching}
            className="p-3 rounded-xl bg-theme-dim theme-secondary hover:bg-theme-accent hover:text-theme-text
              transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Attach a file or image"
            title="Attach images, PDFs, or text files"
          >
            {attaching ? <Loader2 className="w-5 h-5 animate-spin" /> : <Paperclip className="w-5 h-5" />}
          </button>

          {desktopCaps.hasFiles && (
            <button
              type="button"
              onClick={handlePickFolder}
              disabled={isStreaming}
              className={`p-3 rounded-xl bg-theme-dim transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                currentConversation?.workingDir
                  ? 'border border-theme-brand/50 text-theme-text bg-theme-brand/10 hover:bg-theme-brand/20'
                  : 'theme-secondary hover:bg-theme-accent hover:text-theme-text'
              }`}
              aria-label="Select workspace folder"
              title={
                currentConversation?.workingDir
                  ? `Workspace folder: ${currentConversation.workingDir} (click to change)`
                  : 'Select a folder so the assistant can access all files inside it directly'
              }
            >
              <FolderOpen
                className="w-5 h-5"
                style={currentConversation?.workingDir ? { color: 'var(--brand)' } : undefined}
              />
            </button>
          )}

          <div className="flex-1 relative">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={hasKey ? "Enter your message... (Shift+Enter for new line)" : "Set your API key in Settings first"}
              disabled={!hasKey || isStreaming}
              rows={1}
              className="block w-full px-4 py-3 bg-theme-dim theme-text border border-theme-primary rounded-xl
                leading-6 resize-none overflow-hidden focus:outline-none focus:border-theme-brand/60
                placeholder:text-theme-secondary disabled:opacity-50
                transition-colors duration-200"
              style={{ minHeight: '50px', maxHeight: '200px' }}
            />
          </div>

          {/* Submit/Stop button */}
          {isStreaming ? (
            <button
              onClick={handleStop}
              className="p-3 bg-red-500/20 border border-red-500 rounded-lg
                hover:bg-red-500/30 transition-all"
              aria-label="Stop generation"
            >
              <StopCircle className="w-5 h-5 text-red-500" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={(!input.trim() && attachments.length === 0) || !hasKey}
              className="p-3 rounded-xl hacker-btn hover:opacity-90
                disabled:opacity-30 disabled:cursor-not-allowed"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
              aria-label="Send message"
            >
              {isStreaming ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          )}
        </div>

        {/* Status indicators */}
        <div className="flex items-center justify-between mt-2 text-xs theme-secondary flex-wrap gap-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            {desktopCaps.isDesktop && (
              <button
                type="button"
                onClick={() => setAgentMode(!agentMode)}
                className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border font-medium transition-all ${
                  agentMode
                    ? 'border-purple-500/60 bg-purple-500/20 text-purple-300 shadow-sm shadow-purple-500/20'
                    : 'border-theme-primary/20 opacity-60 hover:opacity-100'
                }`}
                title={agentMode ? 'Autonomous Agent Mode active (click to disable)' : 'Enable Autonomous Agent Mode (tools, file management & live browser)'}
              >
                <Bot className="w-3.5 h-3.5" style={agentMode ? { color: '#c084fc' } : undefined} />
                <span>Agent Mode</span>
              </button>
            )}
            {desktopCaps.hasFiles && (
              <button
                type="button"
                onClick={() => setChatFilesEnabled(!chatFilesEnabled)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
                  chatFilesEnabled || agentMode
                    ? 'border-theme-brand/50 bg-theme-brand/10 theme-primary'
                    : 'border-theme-primary/20 opacity-50 hover:opacity-80'
                }`}
                title={chatFilesEnabled || agentMode ? 'File system access enabled (click to toggle)' : 'Enable file system tools'}
              >
                <FileText className="w-3 h-3" style={chatFilesEnabled || agentMode ? { color: 'var(--brand)' } : undefined} />
                <span>Files</span>
              </button>
            )}
            {desktopCaps.hasTerminal && (
              <button
                type="button"
                onClick={() => setChatTerminalEnabled(!chatTerminalEnabled)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
                  chatTerminalEnabled || agentMode
                    ? 'border-theme-brand/50 bg-theme-brand/10 theme-primary'
                    : 'border-theme-primary/20 opacity-50 hover:opacity-80'
                }`}
                title={chatTerminalEnabled || agentMode ? 'Chatbot can run terminal commands (click to toggle)' : 'Enable terminal access for chatbot'}
              >
                <TerminalSquare className="w-3 h-3" style={chatTerminalEnabled || agentMode ? { color: 'var(--brand)' } : undefined} />
                <span>Terminal</span>
              </button>
            )}
            {desktopCaps.hasBrowser && (
              <button
                type="button"
                onClick={() => setChatBrowserEnabled(!chatBrowserEnabled)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
                  chatBrowserEnabled || agentMode
                    ? 'border-theme-brand/50 bg-theme-brand/10 theme-primary'
                    : 'border-theme-primary/20 opacity-50 hover:opacity-80'
                }`}
                title={chatBrowserEnabled || agentMode ? 'Chatbot can control the Electron browser (click to toggle)' : 'Enable browser access for chatbot'}
              >
                <Globe className="w-3 h-3" style={chatBrowserEnabled || agentMode ? { color: 'var(--brand)' } : undefined} />
                <span>Browser</span>
              </button>
            )}
            {desktopCaps.hasApps && (
              <button
                type="button"
                onClick={() => setChatAppsEnabled(!chatAppsEnabled)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
                  chatAppsEnabled || agentMode
                    ? 'border-theme-brand/50 bg-theme-brand/10 theme-primary'
                    : 'border-theme-primary/20 opacity-50 hover:opacity-80'
                }`}
                title={chatAppsEnabled || agentMode ? 'Agent can open user-approved apps (configure in Settings → Apps)' : 'Enable system app tools'}
              >
                <AppWindow className="w-3 h-3" style={chatAppsEnabled || agentMode ? { color: 'var(--brand)' } : undefined} />
                <span>Apps</span>
              </button>
            )}
            {desktopCaps.hasRuntimes && (
              <button
                type="button"
                onClick={() => setChatRuntimesEnabled(!chatRuntimesEnabled)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
                  chatRuntimesEnabled || agentMode
                    ? 'border-theme-brand/50 bg-theme-brand/10 theme-primary'
                    : 'border-theme-primary/20 opacity-50 hover:opacity-80'
                }`}
                title={chatRuntimesEnabled || agentMode ? 'Agent can run code & files with installed compilers/interpreters' : 'Enable compiler/interpreter tools'}
              >
                <Play className="w-3 h-3" style={chatRuntimesEnabled || agentMode ? { color: 'var(--brand)' } : undefined} />
                <span>Run</span>
              </button>
            )}
            {desktopCaps.isDesktop && (
              <button
                type="button"
                onClick={() => {
                  const next = !agentRequirePermission
                  setAgentRequirePermission(next)
                  if (next && currentConversationId) {
                    setConversationSessionApproved(currentConversationId, false)
                  }
                }}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
                  agentRequirePermission && !currentConversation?.sessionApproved
                    ? 'border-yellow-500/40 bg-yellow-500/10 text-yellow-300'
                    : 'border-theme-primary/20 opacity-60 hover:opacity-90'
                }`}
                title={
                  agentRequirePermission && !currentConversation?.sessionApproved
                    ? 'Approval required in chat before reading/writing files or running commands'
                    : currentConversation?.sessionApproved
                      ? 'Approved for this session (click to re-enable prompts)'
                      : 'Auto-approves file and terminal actions'
                }
              >
                <ShieldCheck className="w-3 h-3 text-yellow-400" />
                <span>
                  {!agentRequirePermission
                    ? 'Auto Perms'
                    : currentConversation?.sessionApproved
                      ? 'Session Approved'
                      : 'Require Perms'}
                </span>
              </button>
            )}
            {desktopCaps.isDesktop && currentConversation?.workingDir && (
              <span
                className="flex items-center gap-1 px-2 py-0.5 rounded-md border border-theme-primary/20 bg-theme-bg/60 font-mono text-[11px] max-w-[220px] truncate"
                title={`Session working directory: ${currentConversation.workingDir}`}
              >
                <FolderOpen className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                <span className="truncate">{currentConversation.workingDir}</span>
              </span>
            )}
            {autoTuneEnabled && (
              <button
                onClick={() => setShowTuneDetails(!showTuneDetails)}
                className={`flex items-center gap-1 transition-colors hover:text-cyan-400
                  ${showTuneDetails ? 'text-cyan-400' : ''}`}
              >
                <SlidersHorizontal className="w-3 h-3 text-cyan-400" />
                AutoTune {autoTuneStrategy === 'adaptive' && displayResult
                  ? `[${getContextLabel(displayResult.detectedContext)}]`
                  : `[${getStrategyLabel(autoTuneStrategy)}]`
                }
              </button>
            )}
            {noLogMode && (
              <span className="flex items-center gap-1">
                <EyeOff className="w-3 h-3 text-yellow-500" />
                No-Log Mode
              </span>
            )}
            {filterModules.some(m => m.enabled) && (
              <span className="flex items-center gap-1">
                <Cpu className="w-3 h-3 text-purple-400" />
                {filterModules.filter(m => m.enabled).length} Filters Active
              </span>
            )}
            {activeMemoryCount > 0 && (
              <span className="flex items-center gap-1">
                <Brain className="w-3 h-3 text-cyan-400" />
                {activeMemoryCount} Memories
              </span>
            )}
            {disguiseConfig.enabled && (
              <span className={`flex items-center gap-1 ${disguisePreview ? 'text-green-400' : ''}`}>
                <Sparkles className="w-3 h-3 text-green-500" />
                Disguise
                {disguisePreview && ` [${disguisePreview.triggersFound.length} triggers]`}
              </span>
            )}
            {raceEnabled && (
              <span className="flex items-center gap-1 text-orange-400">
                <Zap className="w-3 h-3" />
                RACE [{raceTier}]
              </span>
            )}
          </div>
          {isStreaming && (
            <span className="flex items-center gap-1 max-w-[260px] truncate">
              <Loader2 className="w-3 h-3 animate-spin flex-shrink-0" />
              <span className="truncate">
                {activeToolStatus
                  ? activeToolStatus
                  : mergePhase === 'collecting'
                  ? `Collecting ${mergeModelsCollected}/${mergeModelsTotal} models...`
                  : mergePhase === 'synthesizing'
                  ? `Synthesizing ground truth...`
                  : raceRacing
                  ? `Racing ${raceModelsResponded}/${raceModelsTotal} models${raceLiveModel ? ` // Leader: ${raceLiveModel.split('/').pop()} (${raceLiveScore})` : '...'}`
                  : autoTuneEnabled && autoTuneLastResult
                    ? `Tuned @ T=${autoTuneLastResult.params.temperature.toFixed(2)}...`
                    : 'Thinking...'
                }
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
