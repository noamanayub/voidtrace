'use client'

import { useRef, useState } from 'react'
import { X, Play, Square, Globe, Loader2 } from 'lucide-react'
import { runAgent, getBridge, type AgentStep } from '@/lib/agent'
import { toast } from '@/lib/toast'

/** Desktop-only browser-agent control. Opens the real agent browser window and drives it. */
export function AgentPanel({ onClose }: { onClose: () => void }) {
  const [goal, setGoal] = useState('')
  const [running, setRunning] = useState(false)
  const [steps, setSteps] = useState<AgentStep[]>([])
  const [answer, setAnswer] = useState('')
  const [maxSteps, setMaxSteps] = useState(15)
  const stopRef = useRef(false)

  const run = async () => {
    if (!goal.trim() || running) return
    setRunning(true); setSteps([]); setAnswer(''); stopRef.current = false
    try {
      const result = await runAgent(
        goal.trim(),
        { onStep: (s) => setSteps((prev) => [...prev, s]), shouldStop: () => stopRef.current },
        maxSteps,
      )
      setAnswer(result)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setAnswer(`Error: ${msg}`)
      toast(msg, 4000)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={running ? undefined : onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Browser agent"
        className="relative w-full max-w-2xl max-h-[calc(100dvh-3rem)] flex flex-col
          bg-theme-bg border border-theme-primary rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-theme-primary">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5" style={{ color: 'var(--brand)' }} />
            <h2 className="text-lg font-semibold">Browser Agent</h2>
          </div>
          <button onClick={onClose} disabled={running} className="p-1.5 rounded-lg hover:bg-theme-accent transition-colors disabled:opacity-40" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          <p className="text-sm theme-secondary">
            Describe a task. The agent opens a real browser window you can watch and acts one step at a time
            using your selected model. It will not log in, buy, post, or do anything irreversible.
          </p>

          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            disabled={running}
            rows={3}
            placeholder="e.g. Find the current UTC time on a time website and tell me."
            className="block w-full px-4 py-3 bg-theme-dim theme-text border border-theme-primary rounded-xl
              resize-none focus:outline-none focus:border-theme-brand/60 placeholder:text-theme-secondary disabled:opacity-50"
          />

          <div className="flex items-center gap-3">
            {running ? (
              <button
                onClick={() => { stopRef.current = true }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors"
              >
                <Square className="w-4 h-4" /> Stop
              </button>
            ) : (
              <button
                onClick={run}
                disabled={!goal.trim()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed"
                style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
              >
                <Play className="w-4 h-4" /> Run
              </button>
            )}
            <label className="text-xs theme-secondary flex items-center gap-2">
              Max steps
              <input
                type="number" min={1} max={40} value={maxSteps}
                onChange={(e) => setMaxSteps(Math.max(1, Math.min(40, Number(e.target.value) || 15)))}
                disabled={running}
                className="w-16 px-2 py-1 bg-theme-dim border border-theme-primary rounded-lg focus:outline-none"
              />
            </label>
            {running && <Loader2 className="w-4 h-4 animate-spin theme-secondary" />}
          </div>

          {steps.length > 0 && (
            <ol className="space-y-2">
              {steps.map((s) => (
                <li key={s.n} className="text-xs bg-theme-dim rounded-lg p-3">
                  <div className="flex items-center gap-2 font-medium">
                    <span className="w-5 h-5 rounded-md bg-theme-accent flex items-center justify-center flex-shrink-0">{s.n}</span>
                    <span style={{ color: 'var(--brand)' }}>{s.action}</span>
                    <span className="truncate theme-secondary">{s.detail}</span>
                  </div>
                  {s.thought && <p className="mt-1 pl-7 theme-secondary [overflow-wrap:anywhere]">{s.thought}</p>}
                </li>
              ))}
            </ol>
          )}

          {answer && (
            <div className="rounded-xl p-4 bg-theme-dim border-l-2" style={{ borderColor: 'var(--brand)' }}>
              <div className="text-xs font-medium mb-1" style={{ color: 'var(--brand)' }}>Result</div>
              <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">{answer}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export { getBridge }
