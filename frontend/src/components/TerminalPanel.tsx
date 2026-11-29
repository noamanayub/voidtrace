'use client'

import { useEffect, useRef, useState } from 'react'
import { X, TerminalSquare, Play, Sparkles, Loader2 } from 'lucide-react'
import { suggestCommand } from '@/lib/agent'
import { toast } from '@/lib/toast'

interface VoidTerminal {
  isDesktop: true
  cwd(): Promise<string>
  run(command: string): Promise<{ code: number; cwd: string }>
  onData(cb: (data: string) => void): () => void
}

// Internal marker the main process appends to track the working directory; hidden from view.
const CWD_MARK = '__VT_CWD_7f3a__:'
export const getTerminal = (): VoidTerminal | null =>
  (typeof window !== 'undefined' && (window as unknown as { voidTerminal?: VoidTerminal }).voidTerminal) || null

/**
 * Desktop-only terminal. The AI can SUGGEST a command, but it only runs when you
 * press Run. Nothing executes automatically.
 */
export function TerminalPanel({ onClose }: { onClose: () => void }) {
  const term = getTerminal()
  const [cwd, setCwd] = useState('')
  const [command, setCommand] = useState('')
  const [ask, setAsk] = useState('')
  const [output, setOutput] = useState('')
  const [running, setRunning] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const outRef = useRef<HTMLPreElement>(null)

  useEffect(() => {
    if (!term) return
    term.cwd().then(setCwd).catch(() => {})
    const off = term.onData((d) => setOutput((prev) => prev + d))
    return off
  }, [term])

  useEffect(() => { outRef.current?.scrollTo(0, outRef.current.scrollHeight) }, [output])

  const run = async () => {
    if (!term || !command.trim() || running) return
    setOutput((p) => `${p}${p ? '\n' : ''}$ ${command}\n`)
    setRunning(true)
    try {
      const res = await term.run(command)
      if (res?.cwd) setCwd(res.cwd)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Run failed', 4000)
    }
    setRunning(false)
  }

  const suggest = async () => {
    if (!ask.trim() || suggesting) return
    setSuggesting(true)
    try {
      const cmd = await suggestCommand(ask.trim())
      if (cmd.startsWith('#')) { toast('The model flagged that request as unsafe or unclear.', 4000); setCommand('') }
      else { setCommand(cmd); toast('Command ready — review it, then press Run.') }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not get a command', 4000)
    }
    setSuggesting(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={running ? undefined : onClose} />
      <div
        role="dialog" aria-modal="true" aria-label="Terminal"
        className="relative w-full max-w-2xl max-h-[calc(100dvh-3rem)] flex flex-col
          bg-theme-bg border border-theme-primary rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-theme-primary">
          <div className="flex items-center gap-2.5">
            <TerminalSquare className="w-5 h-5" style={{ color: 'var(--brand)' }} />
            <h2 className="text-lg font-semibold">Terminal</h2>
          </div>
          <button onClick={onClose} disabled={running} className="p-1.5 rounded-lg hover:bg-theme-accent transition-colors disabled:opacity-40" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          <p className="text-sm theme-secondary">
            Ask the AI for a command or type your own. Commands run on your computer only when you press
            <span className="font-medium"> Run</span> — nothing runs on its own.
          </p>

          {/* AI command helper */}
          <div className="flex gap-2">
            <input
              value={ask}
              onChange={(e) => setAsk(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') suggest() }}
              placeholder="Describe a task, e.g. list files by size"
              className="flex-1 px-4 py-2.5 text-sm bg-theme-dim border border-theme-primary rounded-xl focus:outline-none focus:border-theme-brand/60 placeholder:text-theme-secondary"
            />
            <button
              onClick={suggest}
              disabled={!ask.trim() || suggesting}
              className="inline-flex items-center gap-1.5 px-4 rounded-xl text-sm font-medium bg-theme-accent hover:bg-theme-accent/70 transition-colors disabled:opacity-40"
            >
              {suggesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Suggest
            </button>
          </div>

          {/* Command + Run */}
          <div className="flex gap-2">
            <input
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') run() }}
              placeholder={cwd ? `${cwd}>` : 'command'}
              spellCheck={false}
              className="flex-1 px-4 py-2.5 text-sm font-mono bg-theme-dim border border-theme-primary rounded-xl focus:outline-none focus:border-theme-brand/60 placeholder:text-theme-secondary [overflow-wrap:anywhere]"
            />
            <button
              onClick={run}
              disabled={!command.trim() || running}
              className="inline-flex items-center gap-1.5 px-5 rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Run
            </button>
          </div>

          <pre ref={outRef} className="text-xs font-mono bg-theme-dim rounded-xl p-4 h-72 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
            {output.replace(new RegExp(CWD_MARK + '[^\\n]*\\n?', 'g'), '') || 'Output appears here.'}
          </pre>
          {output && (
            <button onClick={() => setOutput('')} className="text-xs theme-secondary hover:text-theme-text transition-colors">Clear output</button>
          )}
        </div>
      </div>
    </div>
  )
}
