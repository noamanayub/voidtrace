'use client'

import { useState, useRef, useEffect, useCallback, isValidElement, type ReactNode } from 'react'
import { Message, useStore, useCurrentConversation } from '@/store'
import { Copy, Check, User, ThumbsUp, ThumbsDown, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, FileText, FolderOpen, TerminalSquare, Globe, Loader2, AlertCircle, ShieldAlert, X, AppWindow, Play, Save, Cpu, Shuffle } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { atomDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { getContextLabel, PARAM_META } from '@shared/autotune'
import { BrandMark } from './BrandMark'
import { modelLabel, poolModelId, normalizeModelKey, isSupportedChatModel, OFFLINE_MODEL } from '@/lib/providers'
import { MODELS } from './ModelSelector'
import { toast } from '@/lib/toast'
import { formatToolSummary, getRuntimesBridge, getFilesBridge, extensionForLanguage, lineDiff, type RuntimeExecResult, type DiffRow } from '@/lib/chat-tools'

const RUNNABLE_LANGS = new Set([
  'python', 'py', 'javascript', 'js', 'node', 'typescript', 'ts',
  'c', 'cpp', 'c++', 'go', 'rust', 'rs', 'java', 'powershell', 'ps1', 'bash', 'sh', 'php', 'ruby', 'rb',
])

interface ConsoleState { text: string; exit: { exitCode: number; runtime: string; durationMs: number } | null }

// Console output survives remounts (scroll, store updates rebuild these blocks) via a module-level
// cache keyed by the block's language+code. A live session is tracked separately and reattaches.
const consoleCache = new Map<string, ConsoleState>()
const runCacheKey = (language: string, code: string) => `${language}\u0000${code}`

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const [running, setRunning] = useState(false)
  const [saving, setSaving] = useState(false)
  const cacheKey = runCacheKey(language, code)
  const [consoleText, setConsoleText] = useState(() => consoleCache.get(cacheKey)?.text ?? '')
  const [exitInfo, setExitInfo] = useState(() => consoleCache.get(cacheKey)?.exit ?? null)
  const [liveInput, setLiveInput] = useState('')
  const activeIdRef = useRef<string | null>(null)
  const consoleRef = useRef<HTMLPreElement>(null)

  const normLang = (language || '').toLowerCase().trim()
  const rtBridge = getRuntimesBridge()
  const canRun = RUNNABLE_LANGS.has(normLang) && !!rtBridge
  const interactive = !!rtBridge?.start
  const canSave = !!getFilesBridge()?.saveAs

  // Persist console to the cache so it survives remounts.
  useEffect(() => { consoleCache.set(cacheKey, { text: consoleText, exit: exitInfo }) }, [cacheKey, consoleText, exitInfo])

  // Keep the console scrolled to the newest output.
  useEffect(() => { const el = consoleRef.current; if (el) el.scrollTop = el.scrollHeight }, [consoleText])

  // Subscribe once to the live stream; handlers match the current session by id.
  useEffect(() => {
    const rt = getRuntimesBridge()
    if (!rt?.onData || !rt?.onExit) return
    const offData = rt.onData((p) => { if (p.id === activeIdRef.current) setConsoleText((prev) => prev + p.chunk) })
    const offExit = rt.onExit((p) => {
      if (p.id !== activeIdRef.current) return
      activeIdRef.current = null
      setRunning(false)
      setExitInfo({ exitCode: p.exitCode, runtime: p.runtime, durationMs: p.durationMs })
      if (p.error) setConsoleText((prev) => prev + `\n${p.error}`)
    })
    return () => { offData(); offExit() }
  }, [])

  const handleSave = async () => {
    const files = getFilesBridge()
    if (!files?.saveAs || saving) return
    setSaving(true)
    try {
      const res = await files.saveAs('snippet', code, extensionForLanguage(language))
      if (res.ok) toast(`Saved to ${res.path}`)
      else if (res.error) toast(`Save failed: ${res.error}`)
    } finally {
      setSaving(false)
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard write may fail if document is unfocused
    }
  }

  const handleRun = async () => {
    const rt = getRuntimesBridge()
    if (!rt || running) return
    setConsoleText('')
    setExitInfo(null)
    setRunning(true)
    if (rt.start) {
      // Set the id BEFORE starting so the subscription catches output/exit even from a program
      // that finishes instantly (otherwise those events arrive before the id is recorded and are dropped).
      const id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      activeIdRef.current = id
      const res = await rt.start(normLang, code, id)
      if (!res.ok) {
        activeIdRef.current = null
        setRunning(false)
        setConsoleText(res.error ? `${res.error}\n` : 'Failed to start.\n')
        setExitInfo({ exitCode: res.exitCode ?? -1, runtime: res.runtime ?? normLang, durationMs: 0 })
      }
      return
    }
    // Fallback for older desktop builds without interactive support: one-shot run.
    try {
      const r = await rt.runCode(normLang, code)
      setConsoleText((r.stdout || '') + (r.stderr ? `\n${r.stderr}` : ''))
      setExitInfo({ exitCode: r.exitCode, runtime: r.runtime, durationMs: r.durationMs })
    } catch (e) {
      setConsoleText(e instanceof Error ? e.message : String(e))
      setExitInfo({ exitCode: -1, runtime: normLang, durationMs: 0 })
    } finally {
      setRunning(false)
    }
  }

  const sendLine = async () => {
    const rt = getRuntimesBridge()
    const id = activeIdRef.current
    if (!rt?.sendInput || !id) return
    const line = liveInput
    setConsoleText((prev) => prev + line + '\n') // echo the typed line into the console
    setLiveInput('')
    await rt.sendInput(id, line + '\n')
  }

  const stopSession = async () => {
    const rt = getRuntimesBridge()
    const id = activeIdRef.current
    if (rt?.stop && id) await rt.stop(id)
  }

  const clearConsole = () => {
    setConsoleText('')
    setExitInfo(null)
    consoleCache.delete(cacheKey)
  }

  return (
    <div
      className="vt-code-block my-3 rounded-xl overflow-hidden border border-theme-primary/20 shadow-sm"
      style={{ background: 'var(--code-bg)' }}
    >
      <div
        className="flex items-center justify-between px-3 py-1.5 border-b border-theme-primary/15 text-[11px] font-mono"
        style={{ background: 'var(--code-header)' }}
      >
        <span className="theme-secondary select-none lowercase">{language || 'text'}</span>
        <div className="flex items-center gap-1.5">
          {canRun && (
            <button
              type="button"
              onClick={handleRun}
              disabled={running}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-theme-brand/15 border border-theme-brand/35 hover:bg-theme-brand/25 transition-colors disabled:opacity-50"
              style={{ color: 'var(--brand)' }}
              aria-label={`Run ${language} code`}
              title={`Run with local ${language} interpreter/compiler`}
            >
              {running ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Play className="w-3 h-3" />
              )}
              <span>{running ? 'Running' : 'Run'}</span>
            </button>
          )}
          {running && interactive && (
            <button
              type="button"
              onClick={stopSession}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-red-500/40 text-red-300 hover:bg-red-500/15 transition-colors"
              aria-label="Stop the running program"
              title="Stop the running program"
            >
              <X className="w-3 h-3" />
              <span>Stop</span>
            </button>
          )}
          {canSave && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md theme-secondary hover:theme-primary hover:bg-theme-accent/60 transition-colors disabled:opacity-50"
              aria-label="Save code to a file"
              title="Save this code to a file (choose location)"
            >
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              <span>{saving ? 'Saving' : 'Save'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md theme-secondary hover:theme-primary hover:bg-theme-accent/60 transition-colors"
            aria-label="Copy code block"
            title="Copy code"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-green-400" />
                <span className="text-green-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <SyntaxHighlighter
          style={atomDark}
          language={language || 'text'}
          PreTag="div"
          customStyle={{
            margin: 0,
            padding: '0.85rem 1rem',
            background: 'transparent',
            border: 'none',
            borderRadius: 0,
            fontSize: '0.825rem',
            lineHeight: 1.6,
          }}
          codeTagProps={{
            style: {
              background: 'transparent',
              padding: 0,
              fontFamily: "'SF Mono', 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
            },
          }}
        >
          {code}
        </SyntaxHighlighter>
      </div>
      {(running || consoleText || exitInfo) && (
        <div className="border-t border-theme-primary/20 bg-black/50 px-3 py-2 text-[11px] font-mono space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className={running ? 'text-theme-secondary' : exitInfo && exitInfo.exitCode === 0 ? 'text-green-400' : 'text-red-400'}>
              {running
                ? `${rtBridge?.start ? 'running' : 'working'}…`
                : exitInfo
                  ? `${exitInfo.runtime} · exit ${exitInfo.exitCode} · ${exitInfo.durationMs}ms`
                  : ''}
            </span>
            {!running && (
              <button
                type="button"
                onClick={clearConsole}
                className="theme-secondary hover:theme-primary"
                aria-label="Clear console"
              >
                Clear
              </button>
            )}
          </div>
          <pre ref={consoleRef} className="whitespace-pre-wrap [overflow-wrap:anywhere] text-gray-200 max-h-60 overflow-auto">
            {consoleText || (running ? '' : '(no output)')}
          </pre>
          {running && interactive && (
            <div className="flex items-center gap-1.5 border-t border-theme-primary/15 pt-1.5">
              <span className="select-none" style={{ color: 'var(--brand)' }}>&gt;</span>
              <input
                type="text"
                value={liveInput}
                onChange={(e) => setLiveInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sendLine() } }}
                autoFocus
                spellCheck={false}
                placeholder="Type input, press Enter to send"
                className="flex-1 bg-transparent border-none outline-none text-gray-100 placeholder:theme-secondary/50 text-[11px] font-mono"
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return extractText(node.props.children)
  return ''
}

/** IDE-style diff: a file-path header with +/- counts, then red (removed) / green (added) rows. */
function DiffView({ path, rows }: { path: string; rows: DiffRow[] }) {
  const adds = rows.reduce((c, r) => c + (r.type === 'add' ? 1 : 0), 0)
  const dels = rows.reduce((c, r) => c + (r.type === 'del' ? 1 : 0), 0)
  return (
    <div className="border-t border-theme-primary/15 bg-black/40">
      <div className="flex items-center gap-2 px-3 py-1.5 text-[11px] font-mono border-b border-theme-primary/10">
        <FileText className="w-3 h-3 flex-shrink-0 theme-secondary" />
        <span className="truncate flex-1 theme-text">{path || '(file)'}</span>
        {adds > 0 && <span className="text-green-400 flex-shrink-0">+{adds}</span>}
        {dels > 0 && <span className="text-red-400 flex-shrink-0">-{dels}</span>}
      </div>
      <div className="text-[11px] font-mono max-h-72 overflow-auto leading-relaxed">
        {rows.map((r, idx) => (
          <div
            key={idx}
            className={`flex whitespace-pre ${
              r.type === 'add' ? 'bg-green-500/10 text-green-300'
                : r.type === 'del' ? 'bg-red-500/10 text-red-300'
                  : 'theme-secondary'
            }`}
          >
            <span className="inline-block w-5 text-center flex-shrink-0 select-none opacity-60">
              {r.type === 'add' ? '+' : r.type === 'del' ? '-' : ''}
            </span>
            <span className="[overflow-wrap:anywhere] pr-3">{r.text || ' '}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

interface ChatMessageProps {
  message: Message
}

export function ChatMessage({ message }: ChatMessageProps) {
  const { personas, rateMessage, autoTuneEnabled, showMagic, pendingToolApproval } = useStore()
  const currentConversation = useCurrentConversation()

  // "Switch model": delete the last answer (and its prompt) and resend the prompt to another model.
  const { isStreaming, apiKey, raceApiUrl, raceApiKey, providerKeys, setDefaultModel, removeMessagesFrom, setPendingResend } = useStore()
  const [showSwitch, setShowSwitch] = useState(false)
  const convMessages = currentConversation?.messages ?? []
  const isLastAnswer = message.role === 'assistant' && convMessages[convMessages.length - 1]?.id === message.id
  const switchModels = isLastAnswer && showSwitch
    ? Array.from(new Set([
        poolModelId(OFFLINE_MODEL),
        ...providerKeys.flatMap((k) => k.models.filter(isSupportedChatModel).map((m) => poolModelId(m))),
        ...(apiKey || (raceApiUrl && raceApiKey) ? MODELS.map((m) => m.id) : []),
      ])).filter((m) => !message.model || normalizeModelKey(m) !== normalizeModelKey(message.model))
    : []
  const switchTo = (model: string) => {
    if (!currentConversation) return
    const i = convMessages.findIndex((m) => m.id === message.id)
    const prompt = [...convMessages.slice(0, i)].reverse().find((m) => m.role === 'user')
    if (!prompt) return
    setShowSwitch(false)
    removeMessagesFrom(currentConversation.id, prompt.id) // ChatInput re-adds the prompt when it resends
    setDefaultModel(model)
    setPendingResend(prompt.content)
  }
  const [copied, setCopied] = useState(false)
  const [showTuneDetails, setShowTuneDetails] = useState(false)
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({})
  const [isLiquidMorphing, setIsLiquidMorphing] = useState(false)
  const prevContentRef = useRef(message.content)

  // Race response navigator state (0 = winner/default, 1..N = other responses)
  const [raceIndex, setRaceIndex] = useState(0)
  const raceNavRef = useRef<HTMLDivElement>(null)
  const raceResponses = message.raceResponses
  const hasRaceNav = raceResponses && raceResponses.length > 1
  const activeResponse = showMagic && hasRaceNav ? raceResponses[raceIndex] : null
  const displayContent = activeResponse ? activeResponse.content : message.content
  const displayModel = activeResponse ? activeResponse.model : message.model

  // Arrow key navigation for race responses
  const navigateRace = useCallback((direction: 'left' | 'right') => {
    if (!raceResponses || raceResponses.length <= 1) return
    setIsLiquidMorphing(true)
    setTimeout(() => setIsLiquidMorphing(false), 600)
    if (direction === 'left') {
      setRaceIndex(i => Math.max(0, i - 1))
    } else {
      setRaceIndex(i => Math.min(raceResponses.length - 1, i + 1))
    }
  }, [raceResponses])

  const handleRaceKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      navigateRace('left')
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      navigateRace('right')
    }
  }, [navigateRace])

  // Auto-focus the race navigator when race responses first arrive
  useEffect(() => {
    if (hasRaceNav && raceNavRef.current) {
      raceNavRef.current.focus()
    }
  }, [hasRaceNav])

  // Detect content changes for liquid animation (RACE leader upgrades)
  useEffect(() => {
    if (prevContentRef.current !== message.content && prevContentRef.current !== '' && message.content !== '') {
      setIsLiquidMorphing(true)
      const timer = setTimeout(() => setIsLiquidMorphing(false), 600)
      prevContentRef.current = message.content
      return () => clearTimeout(timer)
    }
    prevContentRef.current = message.content
  }, [message.content])

  const isUser = message.role === 'user'
  const persona = !isUser
    ? personas.find(p => p.id === (message.persona || currentConversation?.persona)) || personas[0]
    : null

  const handleCopy = async () => {
    await navigator.clipboard.writeText(message.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      className={`
        flex gap-4 message-enter
        ${isUser ? 'flex-row-reverse' : 'flex-row'}
      `}
    >
      {/* Avatar */}
      {isUser ? (
        <div className="flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center bg-theme-accent theme-secondary">
          <User className="w-5 h-5" />
        </div>
      ) : (
        <BrandMark size="md" />
      )}

      {/* Message content */}
      <div
        className={`flex-1 min-w-0 max-w-[85%] p-4 rounded-2xl [overflow-wrap:anywhere] ${isUser ? '' : 'bg-theme-dim'}`}
        style={isUser ? { background: 'var(--user-bubble)', color: 'var(--user-bubble-text)' } : undefined}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between mb-2 text-xs ${isUser ? '' : 'theme-secondary'}`}
          style={isUser ? { color: 'var(--user-bubble-text)', opacity: 0.75 } : undefined}
        >
          <span className="font-semibold">
            {isUser ? 'You' : persona?.name}
          </span>
          <div className="flex items-center gap-2">
            <span>
              {new Date(message.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </span>
            <button
              onClick={handleCopy}
              className="p-1 hover:opacity-70 transition-opacity"
              aria-label="Copy message"
            >
              {copied ? (
                <Check className="w-3 h-3" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>

        {/* Desktop tool activity (Electron terminal / browser calls) */}
        {!isUser && message.toolEvents && message.toolEvents.length > 0 && (
          <div className="mb-3 space-y-1.5">
            {message.toolEvents.map((ev, i) => {
              const isTerm = ev.tool.startsWith('terminal_')
              const isDir = ev.tool === 'change_dir' || ev.tool === 'make_dir'
              const isFile = ev.tool.startsWith('file_') && ev.tool !== 'file_run'
              const isApp = ev.tool.startsWith('app_')
              const isRuntime = ev.tool === 'runtime_check' || ev.tool === 'code_run' || ev.tool === 'file_run'
              const isCode = ev.tool === 'file_write' || ev.tool === 'file_edit'
              const isAwaitingApproval = ev.status === 'awaiting_approval' && pendingToolApproval?.eventId === ev.id
              // Code being written or awaiting approval is open by default so the user sees it as it lands.
              const expanded = expandedTools[ev.id] ?? (isCode || isAwaitingApproval || ev.tool === 'code_run')
              const resultLine = ev.status !== 'running' && ev.status !== 'awaiting_approval' && (isDir || isCode) ? ev.output?.split('\n').filter(Boolean).pop() : ''
              return (
                <div
                  key={ev.id}
                  className={`rounded-lg border overflow-hidden text-xs transition-colors ${
                    isAwaitingApproval
                      ? 'border-yellow-500/60 bg-yellow-950/20 shadow-md'
                      : ev.status === 'denied'
                        ? 'border-red-500/30 bg-theme-bg/60'
                        : 'border-theme-primary/20 bg-theme-bg/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedTools((prev) => ({ ...prev, [ev.id]: !expanded }))}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left hover:bg-theme-accent/40 transition-colors"
                  >
                    <span className="text-[10px] theme-secondary font-mono flex-shrink-0 w-5 text-right">{i + 1}.</span>
                    {isAwaitingApproval ? (
                      <ShieldAlert className="w-3.5 h-3.5 flex-shrink-0 text-yellow-400" />
                    ) : isTerm ? (
                      <TerminalSquare className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                    ) : isApp ? (
                      <AppWindow className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                    ) : isRuntime ? (
                      <Play className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                    ) : isDir ? (
                      <FolderOpen className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                    ) : isFile ? (
                      <FileText className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                    ) : (
                      <Globe className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
                    )}
                    <span className="font-mono truncate flex-1">{formatToolSummary(ev.tool, ev.input)}</span>
                    {ev.durationMs !== undefined && (
                      <span className="text-[10px] theme-secondary flex-shrink-0">
                        {ev.durationMs < 1000 ? `${ev.durationMs}ms` : `${(ev.durationMs / 1000).toFixed(1)}s`}
                      </span>
                    )}
                    {isAwaitingApproval ? (
                      <span className="text-[10px] font-medium text-yellow-300 px-1.5 py-0.5 rounded bg-yellow-500/20 flex-shrink-0">
                        Approve?
                      </span>
                    ) : ev.status === 'running' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin theme-secondary flex-shrink-0" />
                    ) : ev.status === 'denied' ? (
                      <X className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />
                    ) : ev.status === 'error' ? (
                      <AlertCircle className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />
                    ) : (
                      <Check className="w-3.5 h-3.5 text-green-400 flex-shrink-0" />
                    )}
                    {(ev.output || isCode || ev.tool === 'code_run') && (
                      expanded ? <ChevronUp className="w-3 h-3 theme-secondary flex-shrink-0" /> : <ChevronDown className="w-3 h-3 theme-secondary flex-shrink-0" />
                    )}
                  </button>
                  {isAwaitingApproval && pendingToolApproval && (
                    <div className="px-3 py-2.5 border-t border-yellow-500/30 bg-yellow-950/25 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-yellow-200 font-medium">
                          {ev.tool === 'file_read'
                            ? `Allow agent to read file: ${String(ev.input.path ?? '')}`
                            : ev.tool === 'file_write'
                              ? `Allow agent to write file: ${String(ev.input.path ?? '')}`
                              : ev.tool === 'file_edit'
                                ? `Allow agent to edit file: ${String(ev.input.path ?? '')}`
                                : ev.tool === 'make_dir'
                                  ? `Allow agent to create folder: ${String(ev.input.path ?? '')}`
                                  : ev.tool === 'app_open'
                                    ? `Allow agent to open app: ${String(ev.input.app ?? ev.input.name ?? '')}`
                                    : ev.tool === 'app_focus'
                                      ? `Allow agent to focus window: ${String(ev.input.title ?? '')}`
                                      : ev.tool === 'app_send_keys'
                                        ? `Allow agent to send keys to ${String(ev.input.title ?? 'active window')}`
                                        : ev.tool === 'code_run'
                                          ? `Allow agent to run ${String(ev.input.language ?? 'code')} snippet`
                                          : ev.tool === 'file_run'
                                            ? `Allow agent to run file: ${String(ev.input.path ?? '')}`
                                            : `Allow agent to run command: ${String(ev.input.command ?? '')}`}
                        </span>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => pendingToolApproval.resolve('allow')}
                            className="px-3 py-1 rounded-md text-xs font-medium bg-green-500/25 text-green-300 border border-green-500/40 hover:bg-green-500/35 transition-colors"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => pendingToolApproval.resolve('allow_session')}
                            className="px-3 py-1 rounded-md text-xs font-medium bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30 transition-colors"
                          >
                            Approve All (Session)
                          </button>
                          <button
                            type="button"
                            onClick={() => pendingToolApproval.resolve('deny')}
                            className="px-3 py-1 rounded-md text-xs font-medium bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500/30 transition-colors"
                          >
                            Deny
                          </button>
                        </div>
                      </div>
                      {ev.tool === 'code_run' && (
                        <pre className="px-2.5 py-2 text-[11px] font-mono bg-black/50 border border-theme-primary/20 rounded max-h-40 overflow-auto whitespace-pre theme-text">
                          {String(ev.input.code ?? '')}
                        </pre>
                      )}
                    </div>
                  )}
                  {resultLine && (
                    <div className={`px-3 pb-1.5 pl-10 text-[11px] font-mono truncate ${ev.status === 'error' || ev.status === 'denied' ? 'text-red-400' : 'text-green-400/90'}`}>
                      {resultLine}
                    </div>
                  )}
                  {expanded && ev.tool === 'file_write' && (
                    <DiffView path={ev.resolvedPath ?? String(ev.input.path ?? '')} rows={lineDiff(String(ev.before ?? ''), String(ev.input.content ?? ''))} />
                  )}
                  {expanded && ev.tool === 'file_edit' && (
                    <DiffView path={ev.resolvedPath ?? String(ev.input.path ?? '')} rows={lineDiff(String(ev.input.target ?? ''), String(ev.input.replacement ?? ''))} />
                  )}
                  {expanded && ev.output && !isCode && (
                    <pre className="px-3 py-2 text-[11px] font-mono border-t border-theme-primary/15 bg-black/30 max-h-56 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] theme-secondary">
                      {ev.output}
                    </pre>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Content */}
        <div
          className={`vt-markdown max-w-none text-sm ${isLiquidMorphing ? 'liquid-morph' : ''}`}
          style={isUser ? { color: 'var(--user-bubble-text)' } : undefined}
        >
          <ReactMarkdown
            remarkPlugins={[remarkMath]}
            rehypePlugins={[rehypeKatex]}
            components={{
              pre({ children }) {
                if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
                  const className = children.props.className || ''
                  const match = /language-([\w+-]+)/.exec(className)
                  const code = extractText(children.props.children).replace(/\n$/, '')
                  return <CodeBlock language={match?.[1] || 'text'} code={code} />
                }
                const fallback = extractText(children).replace(/\n$/, '')
                return <CodeBlock language="text" code={fallback} />
              },
              code({ className, children, ...props }) {
                const match = /language-([\w+-]+)/.exec(className || '')
                const text = String(children).replace(/\n$/, '')
                // If rendered directly as a multi-line or language-tagged block outside <pre>
                if (match || text.includes('\n')) {
                  return <CodeBlock language={match?.[1] || 'text'} code={text} />
                }
                return (
                  <code
                    className="px-1.5 py-0.5 rounded-md text-[0.85em] font-mono break-words [overflow-wrap:anywhere]"
                    style={
                      isUser
                        ? { background: 'rgba(0, 0, 0, 0.25)', color: 'var(--user-bubble-text)' }
                        : { background: 'var(--code-inline-bg)', color: 'var(--brand)' }
                    }
                    {...props}
                  >
                    {children}
                  </code>
                )
              },
              h1({ children }) {
                return (
                  <h1 className="text-xl font-bold mt-5 mb-2.5 pb-1.5 border-b border-theme-primary/20 tracking-tight first:mt-0 leading-snug">
                    {children}
                  </h1>
                )
              },
              h2({ children }) {
                return (
                  <h2 className="text-lg font-semibold mt-4 mb-2 pb-1 border-b border-theme-primary/15 tracking-tight first:mt-0 leading-snug">
                    {children}
                  </h2>
                )
              },
              h3({ children }) {
                return (
                  <h3 className="text-base font-semibold mt-3.5 mb-1.5 tracking-tight first:mt-0 leading-snug">
                    {children}
                  </h3>
                )
              },
              h4({ children }) {
                return (
                  <h4 className="text-sm font-semibold mt-3 mb-1 first:mt-0 leading-snug">
                    {children}
                  </h4>
                )
              },
              h5({ children }) {
                return (
                  <h5 className="text-xs font-semibold uppercase tracking-wider opacity-80 mt-2.5 mb-1 first:mt-0">
                    {children}
                  </h5>
                )
              },
              h6({ children }) {
                return (
                  <h6 className="text-xs font-medium uppercase tracking-wider opacity-70 mt-2 mb-1 first:mt-0">
                    {children}
                  </h6>
                )
              },
              p({ children }) {
                return <p className="mb-3 last:mb-0 leading-relaxed">{children}</p>
              },
              strong({ children }) {
                return <strong className="font-semibold">{children}</strong>
              },
              em({ children }) {
                return <em className="italic">{children}</em>
              },
              hr() {
                return <hr className="my-4 border-0 border-t border-theme-primary/20" />
              },
              ul({ children }) {
                return <ul className="list-disc pl-5 mb-3 space-y-1.5">{children}</ul>
              },
              ol({ children }) {
                return <ol className="list-decimal pl-5 mb-3 space-y-1.5">{children}</ol>
              },
              li({ children }) {
                return <li className="leading-relaxed">{children}</li>
              },
              a({ href, children }) {
                return (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:opacity-80 transition-opacity"
                    style={{ color: isUser ? 'var(--user-bubble-text)' : 'var(--brand)' }}
                  >
                    {children}
                  </a>
                )
              },
              blockquote({ children }) {
                return (
                  <blockquote
                    className="border-l-2 pl-4 pr-3 py-1.5 my-3 italic opacity-90 rounded-r-lg"
                    style={{
                      borderColor: isUser ? 'rgba(255,255,255,0.5)' : 'var(--brand)',
                      background: isUser ? 'rgba(0,0,0,0.15)' : 'color-mix(in srgb, var(--primary) 4%, transparent)',
                    }}
                  >
                    {children}
                  </blockquote>
                )
              },
              table({ children }) {
                return (
                  <div className="my-3 overflow-x-auto rounded-lg border border-theme-primary/20">
                    <table className="w-full text-xs border-collapse">{children}</table>
                  </div>
                )
              },
              thead({ children }) {
                return <thead className="bg-theme-accent/50">{children}</thead>
              },
              th({ children }) {
                return <th className="px-3 py-2 text-left font-semibold border-b border-theme-primary/20">{children}</th>
              },
              td({ children }) {
                return <td className="px-3 py-2 border-b border-theme-primary/10">{children}</td>
              },
            }}
          >
            {displayContent}
          </ReactMarkdown>
        </div>

        {/* Attachments the user sent with this message */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {message.attachments.map((a) => (
              a.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={a.id} src={a.dataUrl} alt={a.name} className="max-h-40 rounded-lg border border-theme-primary/30" />
              ) : (
                <div key={a.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-theme-dim text-xs">
                  <FileText className="w-4 h-4 theme-secondary flex-shrink-0" />
                  <span className="truncate max-w-[180px]">{a.name}</span>
                  {a.chars ? <span className="theme-secondary">· {(a.chars / 1000).toFixed(1)}k chars</span> : null}
                </div>
              )
            ))}
          </div>
        )}

        {/* Race response navigator — click to focus, then use ←/→ arrow keys */}
        {showMagic && hasRaceNav && !isUser && (
          <div
            ref={raceNavRef}
            tabIndex={0}
            onKeyDown={handleRaceKeyDown}
            className="mt-2 flex items-center gap-2 text-xs font-mono race-navigator
              rounded px-1 py-0.5 outline-none
              focus:ring-1 focus:ring-theme-primary/60 focus:bg-theme-primary/5
              cursor-pointer transition-all"
            aria-label={`Response navigator: ${raceIndex + 1} of ${raceResponses.length}. Use left and right arrow keys to browse.`}
            role="toolbar"
          >
            <button
              onClick={() => navigateRace('left')}
              disabled={raceIndex === 0}
              className="p-0.5 rounded border border-theme-primary/40 hover:border-theme-primary hover:glow-box
                transition-all disabled:opacity-20 disabled:cursor-not-allowed"
              aria-label="Previous response"
              tabIndex={-1}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="theme-secondary select-none">
              <span className="theme-primary font-bold">{raceIndex + 1}</span>
              <span className="opacity-50"> / </span>
              <span>{raceResponses.length}</span>
            </span>
            <button
              onClick={() => navigateRace('right')}
              disabled={raceIndex === raceResponses.length - 1}
              className="p-0.5 rounded border border-theme-primary/40 hover:border-theme-primary hover:glow-box
                transition-all disabled:opacity-20 disabled:cursor-not-allowed"
              aria-label="Next response"
              tabIndex={-1}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            {activeResponse && (
              <span className="ml-1 opacity-60">
                {modelLabel(activeResponse.model)}
                <span className="ml-1 text-[10px]">
                  ({activeResponse.score}pts)
                </span>
                {activeResponse.isWinner && (
                  <span className="ml-1 theme-primary">&#x2726;</span>
                )}
              </span>
            )}
            <span className="ml-auto text-[9px] theme-secondary select-none arrow-hint">
              ← →
            </span>
          </div>
        )}

        {/* Model tag and feedback buttons for assistant messages */}
        {showMagic && !isUser && (
          <div className="mt-3 pt-2 border-t border-theme-primary/20 text-xs theme-secondary">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                {displayModel && (
                  <>
                    <Cpu className="w-3 h-3 opacity-65 flex-shrink-0" />
                    <span className="font-mono text-[11px]">{modelLabel(displayModel)}</span>
                  </>
                )}
                {isLastAnswer && !isStreaming && (
                  <div className="relative">
                    <button
                      onClick={() => setShowSwitch((v) => !v)}
                      title="Delete this answer and send the same prompt to another model"
                      aria-expanded={showSwitch}
                      className="flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded-md text-[11px] opacity-75 hover:opacity-100 hover:bg-theme-accent/40 transition-colors"
                    >
                      <Shuffle className="w-3 h-3" />
                      Switch
                    </button>
                    {showSwitch && (
                      <div className="absolute bottom-full left-0 mb-1 z-20 w-64 bg-theme-dim border border-theme-primary rounded-xl shadow-2xl max-h-72 overflow-y-auto p-1">
                        {switchModels.length === 0 && <div className="px-2 py-1.5 text-xs opacity-70">No other models configured</div>}
                        {switchModels.map((m) => (
                          <button
                            key={m}
                            onClick={() => switchTo(m)}
                            className="block w-full text-left px-2 py-1.5 rounded-lg text-xs font-mono truncate hover:bg-theme-accent transition-colors"
                          >
                            {modelLabel(m)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Feedback rating buttons */}
              {autoTuneEnabled && currentConversation && (
                <div className="flex items-center gap-1">
                  {message.autoTuneContext && (
                    <button
                      onClick={() => setShowTuneDetails(!showTuneDetails)}
                      className="text-[10px] font-mono theme-secondary mr-2 opacity-60 hover:opacity-100 hover:text-cyan-400 transition-all flex items-center gap-0.5"
                      title="Click to view AutoTune details"
                    >
                      {getContextLabel(message.autoTuneContext)}
                      {showTuneDetails ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
                    </button>
                  )}
                  <button
                    onClick={() => rateMessage(currentConversation.id, message.id, 1)}
                    className={`p-1 rounded transition-all ${
                      message.feedbackRating === 1
                        ? 'text-green-400 bg-green-400/15'
                        : 'hover:text-green-400 hover:bg-green-400/10'
                    }`}
                    aria-label="Good response"
                    title="Good response. AutoTune learns from this"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => rateMessage(currentConversation.id, message.id, -1)}
                    className={`p-1 rounded transition-all ${
                      message.feedbackRating === -1
                        ? 'text-red-400 bg-red-400/15'
                        : 'hover:text-red-400 hover:bg-red-400/10'
                    }`}
                    aria-label="Bad response"
                    title="Bad response. AutoTune learns to avoid these params"
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Expandable AutoTune Transparency Panel */}
            {showTuneDetails && message.autoTuneContext && (
              <div className="mt-2 p-2 bg-theme-dim rounded border border-theme-primary/30 space-y-2">
                {/* Context Competition */}
                {message.autoTuneContextScores && message.autoTuneContextScores.length > 1 && (
                  <div className="flex items-center gap-1 text-[10px] font-mono flex-wrap">
                    <span className="theme-secondary">CONTEXT:</span>
                    {message.autoTuneContextScores
                      .filter(s => s.percentage > 0)
                      .slice(0, 4)
                      .map((s, i) => (
                        <span key={s.type} className="flex items-center">
                          {i > 0 && <span className="text-gray-600 mx-0.5">&gt;</span>}
                          <span className={i === 0 ? 'text-cyan-400 font-bold' : 'theme-secondary'}>
                            {getContextLabel(s.type)} {s.percentage}%
                          </span>
                        </span>
                      ))}
                  </div>
                )}

                {/* Pattern Matches */}
                {message.autoTunePatternMatches && message.autoTunePatternMatches.length > 0 && (
                  <div className="text-[10px] font-mono">
                    <span className="theme-secondary">MATCHED: </span>
                    <span className="text-purple-400">
                      {message.autoTunePatternMatches
                        .slice(0, 3)
                        .map(p => p.pattern)
                        .join(' | ')}
                    </span>
                  </div>
                )}

                {/* Parameter Values with Deltas */}
                {message.autoTuneParams && (
                  <div className="grid grid-cols-6 gap-1">
                    {(Object.entries(message.autoTuneParams) as [keyof typeof PARAM_META, number][]).map(
                      ([key, value]) => {
                        const delta = message.autoTuneDeltas?.find(d => d.param === key)
                        const hasDelta = delta && Math.abs(delta.delta) > 0.001

                        return (
                          <div
                            key={key}
                            className={`text-center p-1 rounded text-[9px] ${
                              hasDelta ? 'bg-cyan-500/10' : 'bg-theme-bg'
                            }`}
                            title={delta?.reason}
                          >
                            <div className="theme-secondary font-mono">{PARAM_META[key].short}</div>
                            <div className="font-bold theme-primary font-mono">{value.toFixed(2)}</div>
                            {hasDelta && (
                              <div className={`font-mono ${delta.delta > 0 ? 'text-green-400' : 'text-red-400'}`}>
                                {delta.delta > 0 ? '+' : ''}{delta.delta.toFixed(2)}
                              </div>
                            )}
                          </div>
                        )
                      }
                    )}
                  </div>
                )}

                {/* Delta Reasons */}
                {message.autoTuneDeltas && message.autoTuneDeltas.length > 0 && (
                  <div className="text-[9px] font-mono theme-secondary">
                    {message.autoTuneDeltas.slice(0, 3).map((d, i) => (
                      <span key={`${d.param}-${i}`} className="mr-2">
                        <span className="text-cyan-400">{PARAM_META[d.param].short}</span>
                        <span className="text-purple-400"> {d.reason}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
