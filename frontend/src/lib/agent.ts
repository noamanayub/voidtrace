/**
 * Browser agent loop. Runs only in the Electron desktop app, where window.voidAgent
 * (a controllable browser) exists. Each step: observe the page, ask the model for one
 * action, run it, repeat until the model says finish or the step cap is hit.
 *
 * The model is given numbered interactive elements and acts by index, so it works with
 * any model (no vision required). Everything happens in a visible browser window the
 * user watches and can close at any time.
 */
import { useStore } from '@/store'
import { sendMessage } from '@shared/openrouter'
import { sendWithAutoSwitch, type DirectMessage } from './providers'

export interface PageObservation { url: string; title: string; elements: string[]; text: string }

export interface VoidAgentBridge {
  isDesktop: true
  open(): Promise<boolean>
  close(): Promise<boolean>
  navigate(url: string): Promise<PageObservation>
  observe(): Promise<PageObservation>
  click(index: number): Promise<{ ok: boolean } & PageObservation>
  type(index: number, text: string): Promise<{ ok: boolean } & PageObservation>
  pressEnter(): Promise<PageObservation>
  scroll?(direction: 'up' | 'down'): Promise<PageObservation>
  back?(): Promise<PageObservation>
}

export const getBridge = (): VoidAgentBridge | null =>
  (typeof window !== 'undefined' && (window as unknown as { voidAgent?: VoidAgentBridge }).voidAgent) || null

export interface AgentStep { n: number; thought: string; action: string; detail: string }
export type Action =
  | { action: 'navigate'; url: string; thought?: string }
  | { action: 'click'; index: number; thought?: string }
  | { action: 'type'; index: number; text: string; thought?: string }
  | { action: 'press_enter'; thought?: string }
  | { action: 'finish'; answer: string; thought?: string }

const SYSTEM = `You are a careful web-browsing agent. You control a real browser one action at a time.
Each turn you receive the current page: its URL, visible text, and a numbered list of interactive elements like "[3] <button> Search".
Reply with ONE action as strict JSON, nothing else:
{"thought":"why","action":"navigate","url":"https://..."}
{"thought":"why","action":"click","index":3}
{"thought":"why","action":"type","index":3,"text":"what to type"}
{"thought":"why","action":"press_enter"}
{"thought":"why","action":"finish","answer":"the result for the user"}
Rules: act on elements by their index. Type into a field, then press_enter or click the search/submit button. Prefer the fewest steps. When the task is done, use finish with the answer.
Do NOT log in, enter passwords or payment details, make purchases, post content, or take any irreversible action — if the task needs that, finish and explain what the user must do themselves.`

/** Pull the first JSON object out of a model reply and coerce it to an Action. */
export function parseAction(raw: string): Action {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end < 0) throw new Error('Model did not return an action')
  const obj = JSON.parse(raw.slice(start, end + 1))
  const a = String(obj.action || '').toLowerCase()
  if (a === 'navigate') return { action: 'navigate', url: String(obj.url), thought: obj.thought }
  if (a === 'click') return { action: 'click', index: Number(obj.index), thought: obj.thought }
  if (a === 'type') return { action: 'type', index: Number(obj.index), text: String(obj.text ?? ''), thought: obj.thought }
  if (a === 'press_enter') return { action: 'press_enter', thought: obj.thought }
  if (a === 'finish') return { action: 'finish', answer: String(obj.answer ?? ''), thought: obj.thought }
  throw new Error(`Unknown action: ${a}`)
}

const renderObs = (o: PageObservation) =>
  `URL: ${o.url}\nTITLE: ${o.title}\n\nVISIBLE TEXT:\n${o.text}\n\nELEMENTS:\n${o.elements.join('\n')}`

/** Send one prompt to the user's currently selected model, deterministically, with multi-key failover. */
async function callModel(prompt: string, system = SYSTEM): Promise<string> {
  const s = useStore.getState()
  const messages: DirectMessage[] = [{ role: 'system', content: system }, { role: 'user', content: prompt }]
  const openRouterModelId = s.apiKey && !s.defaultModel.startsWith('pool:') && !s.defaultModel.startsWith('direct:')
    ? s.defaultModel
    : undefined
  const { content } = await sendWithAutoSwitch({
    modelId: s.defaultModel,
    providerKeys: s.providerKeys,
    messages,
    temperature: 0,
    openRouterModelId,
    openRouterSend: openRouterModelId
      ? (orModelId) => sendMessage({ messages, model: orModelId, apiKey: s.apiKey, temperature: 0 })
      : undefined,
  })
  return content
}

const CMD_SYSTEM = `You translate a plain-language request into ONE shell command for the user's terminal.
Platform: ${typeof navigator !== 'undefined' && /win/i.test(navigator.platform) ? 'Windows PowerShell' : 'a POSIX shell (bash)'}.
Reply with ONLY the command, no explanation, no code fences, no comments. One line when possible.
Never produce a destructive command (deleting many files, formatting disks, fork bombs, disabling security). If the request is destructive or unclear, reply exactly: # unsafe or unclear`

/** Ask the model for a single shell command. The caller shows it for approval; it never runs on its own. */
export async function suggestCommand(request: string): Promise<string> {
  const raw = await callModel(request, CMD_SYSTEM)
  return raw.replace(/^```[a-z]*\n?|\n?```$/g, '').trim().split('\n')[0].trim()
}

export interface RunHooks {
  onStep: (step: AgentStep) => void
  shouldStop: () => boolean
}

/** Run the agent toward `goal`. Returns the final answer or a stop/limit note. */
export async function runAgent(goal: string, hooks: RunHooks, maxSteps = 15): Promise<string> {
  const bridge = getBridge()
  if (!bridge) throw new Error('The agent only works in the VoidTrace desktop app.')
  await bridge.open()
  let obs = await bridge.observe()
  const history: string[] = []

  for (let n = 1; n <= maxSteps; n++) {
    if (hooks.shouldStop()) return 'Stopped by you.'
    const prompt = `TASK: ${goal}\n\nSTEPS SO FAR:\n${history.join('\n') || '(none)'}\n\nCURRENT PAGE:\n${renderObs(obs)}\n\nReturn the next action as JSON.`
    const action = parseAction(await callModel(prompt))
    const detail =
      action.action === 'navigate' ? action.url :
      action.action === 'type' ? `[${action.index}] "${action.text}"` :
      action.action === 'click' ? `[${action.index}]` :
      action.action === 'finish' ? action.answer : ''
    hooks.onStep({ n, thought: action.thought || '', action: action.action, detail })
    history.push(`${n}. ${action.action} ${detail}`)

    if (action.action === 'finish') return action.answer
    if (hooks.shouldStop()) return 'Stopped by you.'
    try {
      if (action.action === 'navigate') obs = await bridge.navigate(action.url)
      else if (action.action === 'click') obs = await bridge.click(action.index)
      else if (action.action === 'type') obs = await bridge.type(action.index, action.text)
      else if (action.action === 'press_enter') obs = await bridge.pressEnter()
    } catch (e) {
      history.push(`   (action failed: ${e instanceof Error ? e.message : e})`)
      obs = await bridge.observe()
    }
  }
  return `Reached the ${maxSteps}-step limit without finishing. Refine the task or raise the limit.`
}
