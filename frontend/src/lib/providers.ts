/**
 * Direct model providers (bring your own key).
 *
 * The app is a static export, so every call goes straight from the browser to the
 * provider. Only providers whose APIs allow browser CORS are listed (checked 2026-11).
 * All are OpenAI-compatible except Anthropic, which uses its native Messages API.
 */

export type ProviderId =
  | 'anthropic' | 'openai' | 'gemini' | 'deepseek' | 'moonshot'
  | 'xai' | 'mistral' | 'groq' | 'together' | 'qwen'
  | 'zhipu' | 'meta' | 'stepfun' | 'tencent' | 'xiaomi' | 'meituan'
  | 'ollama' | 'custom'

export interface ProviderDef {
  id: ProviderId
  name: string
  baseUrl: string          // OpenAI-compatible root (…/v1); Anthropic uses its own
  keyUrl: string           // where the user gets a key
  placeholder: string
  fallbackModels: string[] // shown if the live model list can't be loaded
}

export const PROVIDERS: ProviderDef[] = [
  { id: 'anthropic', name: 'Anthropic (Claude)', baseUrl: 'https://api.anthropic.com/v1', keyUrl: 'https://console.anthropic.com/settings/keys', placeholder: 'sk-ant-...', fallbackModels: ['claude-opus-4-1', 'claude-sonnet-4-5', 'claude-haiku-4-5'] },
  { id: 'openai', name: 'OpenAI (GPT, Codex)', baseUrl: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys', placeholder: 'sk-...', fallbackModels: ['gpt-4.1', 'gpt-4o', 'gpt-4o-mini', 'o4-mini'] },
  { id: 'gemini', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyUrl: 'https://aistudio.google.com/apikey', placeholder: 'AIza...', fallbackModels: ['gemini-3.8-flash'] },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', keyUrl: 'https://platform.deepseek.com/api_keys', placeholder: 'sk-...', fallbackModels: ['deepseek-chat', 'deepseek-reasoner'] },
  { id: 'moonshot', name: 'Moonshot (Kimi)', baseUrl: 'https://api.moonshot.ai/v1', keyUrl: 'https://platform.moonshot.ai/console/api-keys', placeholder: 'sk-...', fallbackModels: ['kimi-k2-0905-preview', 'moonshot-v1-128k'] },
  { id: 'xai', name: 'xAI (Grok)', baseUrl: 'https://api.x.ai/v1', keyUrl: 'https://console.x.ai', placeholder: 'xai-...', fallbackModels: ['grok-4', 'grok-3-mini'] },
  { id: 'mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys', placeholder: 'API key', fallbackModels: ['mistral-large-latest', 'mistral-small-latest', 'codestral-latest'] },
  { id: 'qwen', name: 'Alibaba (Qwen)', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', keyUrl: 'https://modelstudio.console.alibabacloud.com', placeholder: 'sk-...', fallbackModels: ['qwen-max', 'qwen-plus', 'qwen-turbo'] },
  { id: 'zhipu', name: 'Zhipu AI (GLM)', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys', placeholder: 'API key', fallbackModels: ['glm-4.5', 'glm-4-plus', 'glm-4-flash'] },
  { id: 'meta', name: 'Meta (Llama)', baseUrl: 'https://api.llama.com/compat/v1', keyUrl: 'https://llama.developer.meta.com', placeholder: 'LLM|...', fallbackModels: ['Llama-4-Maverick-17B-128E-Instruct-FP8', 'Llama-4-Scout-17B-16E-Instruct-FP8', 'Llama-3.3-70B-Instruct'] },
  { id: 'stepfun', name: 'StepFun (Step)', baseUrl: 'https://api.stepfun.com/v1', keyUrl: 'https://platform.stepfun.com/interface-key', placeholder: 'API key', fallbackModels: ['step-2-16k', 'step-1-8k', 'step-1-flash'] },
  { id: 'tencent', name: 'Tencent (Hunyuan)', baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1', keyUrl: 'https://console.cloud.tencent.com/hunyuan/api-key', placeholder: 'sk-...', fallbackModels: ['hunyuan-turbos-latest', 'hunyuan-t1-latest', 'hunyuan-lite'] },
  { id: 'xiaomi', name: 'Xiaomi (MiMo)', baseUrl: 'https://api.xiaomimimo.com/v1', keyUrl: 'https://platform.xiaomimimo.com', placeholder: 'API key', fallbackModels: ['mimo-v2-flash', 'mimo-7b-rl'] },
  { id: 'meituan', name: 'Meituan (LongCat)', baseUrl: 'https://api.longcat.chat/openai/v1', keyUrl: 'https://longcat.chat/platform', placeholder: 'API key', fallbackModels: ['LongCat-Flash-Chat', 'LongCat-Flash-Thinking'] },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys', placeholder: 'gsk_...', fallbackModels: ['llama-3.3-70b-versatile'] },
  { id: 'together', name: 'Together AI', baseUrl: 'https://api.together.xyz/v1', keyUrl: 'https://api.together.ai/settings/api-keys', placeholder: 'API key', fallbackModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo'] },
  { id: 'ollama', name: 'Ollama (Offline / Local)', baseUrl: 'http://127.0.0.1:11434/v1', keyUrl: 'https://ollama.com', placeholder: 'Optional (local Ollama requires no key)', fallbackModels: ['iamherebefore/anything-1:3b', 'qwen3:8b', 'llama3.2'] },
  { id: 'custom', name: 'Custom (OpenAI-compatible)', baseUrl: '', keyUrl: '', placeholder: 'API key (optional for local servers)', fallbackModels: [] },
]

// The offline model's only published tag; plain 'iamherebefore/anything-1' (= :latest) doesn't exist on the registry.
export const OFFLINE_MODEL = 'iamherebefore/anything-1:3b'

export const getProvider = (id: ProviderId) => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1]

export interface ProviderKey {
  id: string
  provider: ProviderId
  label: string
  key: string
  baseUrl?: string   // only for custom
  models: string[]
  addedAt: number
}

// ── Model IDs ────────────────────────────────────────────────────────
// Direct models are stored as "direct:<keyId>:<model>" (legacy/pinned) or
// "pool:<model>" (auto-switching across all keys & providers that serve this model).
// Model names may contain ':' (e.g. Ollama "qwen3:8b"), so split only twice.
const PREFIX = 'direct:'
const POOL_PREFIX = 'pool:'

export const directModelId = (keyId: string, model: string) => `${PREFIX}${keyId}:${model}`
export const poolModelId = (model: string) => `${POOL_PREFIX}${model}`

export function parseDirectModel(id: string): { keyId: string; model: string } | null {
  if (!id.startsWith(PREFIX)) return null
  const rest = id.slice(PREFIX.length)
  const i = rest.indexOf(':')
  return i > 0 ? { keyId: rest.slice(0, i), model: rest.slice(i + 1) } : null
}

export function parsePoolModel(id: string): string | null {
  if (!id.startsWith(POOL_PREFIX)) return null
  const model = id.slice(POOL_PREFIX.length)
  return model || null
}

/** Canonical model key for deduplicating & matching across multiple keys / providers. */
export function normalizeModelKey(id: string): string {
  const raw = parsePoolModel(id) ?? parseDirectModel(id)?.model ?? id
  const name = (raw.split('/').pop() ?? raw).trim().toLowerCase()
  return name.replace(/:latest$/, '').replace(/anything-1:\w+$/, 'anything-1')
}

/** Short name for headers and message footers. */
export function modelLabel(id: string): string {
  return parsePoolModel(id) ?? parseDirectModel(id)?.model ?? id.split('/').pop() ?? id
}

const baseUrlOf = (k: Pick<ProviderKey, 'provider' | 'baseUrl'>) =>
  (k.provider === 'custom' || k.provider === 'ollama' ? (k.baseUrl || getProvider(k.provider).baseUrl) : getProvider(k.provider).baseUrl).replace(/\/+$/, '')

const anthropicHeaders = (key: string) => ({
  'x-api-key': key,
  'anthropic-version': '2023-06-01',
  // Required for Anthropic to accept calls straight from a browser.
  'anthropic-dangerous-direct-browser-access': 'true',
  'content-type': 'application/json',
})

// Gemini and Kimi reject any header beyond these two in CORS preflight.
const openaiHeaders = (key: string): Record<string, string> =>
  key ? { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }

// Plain-language fallbacks; HTTP/2 responses carry no statusText, so an empty body left the message blank.
const STATUS_HINTS: Record<number, string> = {
  400: 'The provider rejected the request. Try another model',
  402: 'Out of credits on this account',
  404: 'This model is not available for your key. Pick another model',
  429: 'Rate limit or quota reached. Wait a minute or pick another model',
  500: 'The provider had an internal error. Try again',
  502: 'The provider is temporarily unreachable. Try again shortly',
  503: 'The provider is overloaded or down right now. Try again in a minute or pick another model',
  504: 'The provider timed out. Try again or pick a faster model',
}

/** Error text from any provider: {error:{message}}, {message}, Gemini's [{error:{…}}] or plain text. */
export async function readErrorMessage(res: Response): Promise<string> {
  const text = await res.text().catch(() => '')
  try {
    const body = JSON.parse(text)
    const b = Array.isArray(body) ? body[0] : body
    return b?.error?.message || b?.message || (typeof b?.error === 'string' ? b.error : '') || ''
  } catch {
    return text.trim().slice(0, 300)
  }
}

// Drop non-chat, deprecated, WebSocket-only, Responses-only, or broken preview models.
const UNSUPPORTED_CHAT_MODEL = new RegExp(
  [
    // Non-chat modalities
    'embed', 'whisper', 'tts', 'dall-e', 'image', 'audio', 'realtime', 'moderation',
    // OCR models (glm-ocr, deepseek-ocr) only serve the RAG file reader, never chat
    '[-_/]ocr\\b',
    'transcribe', 'imagen', 'aqa', 'veo', 'rerank', 'speech', 'lyria', 'sora',
    // Broken / specialized / non-standard Gemini & Google models
    'antigravity', 'computer-use', 'deep-research', 'robotics', 'nano-banana', 'banana',
    'learnlm', 'bison', 'gecko', 'live-', 'native-audio', 'dialog',
    '^gemini-1\\.0', '^gemini-1\\.5', 'gemini-pro-vision', '^gemini-pro$',
    // Legacy / non-ChatCompletions OpenAI models
    'babbage', 'davinci', 'curie', 'ada', 'codex-mini', '^o1-pro', '^o3-pro', 'search-preview',
  ].join('|'),
  'i',
)

/** Returns true if a provider model ID is a working standard chat-completions model. */
export function isSupportedChatModel(id: string): boolean {
  return Boolean(id) && !UNSUPPORTED_CHAT_MODEL.test(id)
}

/**
 * Fetch the model list for a key. Throws a readable error if the key is rejected.
 */
export async function fetchProviderModels(k: Pick<ProviderKey, 'provider' | 'key' | 'baseUrl'>): Promise<string[]> {
  const base = baseUrlOf(k)
  if (!base) throw new Error('Enter the base URL of your OpenAI-compatible server.')

  // For Ollama / local servers, try standard /models first, then fallback to native /api/tags if needed
  try {
    const res = await fetch(`${base}/models`, {
      headers: k.provider === 'anthropic' ? anthropicHeaders(k.key) : openaiHeaders(k.key),
    })
    if (res.ok) {
      const data = await res.json()
      const list: { id?: string; name?: string }[] = Array.isArray(data) ? data : (data.data ?? data.models ?? [])
      const models = list
        .map((m) => (m.id ?? m.name ?? '').replace(/^models\//, ''))
        .filter(isSupportedChatModel)
        .sort()
      if (models.length > 0) return models
    }
  } catch (err) {
    if (k.provider !== 'ollama') {
      const msg = err instanceof Error ? err.message : String(err)
      throw new Error(`Could not load models from ${base}: ${msg}`)
    }
  }

  if (k.provider === 'ollama') {
    // Native Ollama tags endpoint
    try {
      const nativeBase = base.replace(/\/v1\/?$/, '')
      const res = await fetch(`${nativeBase}/api/tags`)
      if (res.ok) {
        const data = await res.json()
        const list = (data.models ?? []) as { name?: string; model?: string }[]
        const tags = list.map((m) => m.name || m.model || '').filter(Boolean).sort()
        if (tags.length > 0) return tags
      }
    } catch {}
    return getProvider('ollama').fallbackModels
  }

  const res = await fetch(`${base}/models`, {
    headers: k.provider === 'anthropic' ? anthropicHeaders(k.key) : openaiHeaders(k.key),
  })
  if (!res.ok) {
    const msg = (await readErrorMessage(res)) || STATUS_HINTS[res.status] || 'request failed'
    throw new Error(res.status === 401 || res.status === 403 ? `Key rejected: ${msg}` : `Could not load models (${res.status}): ${msg}`)
  }
  const data = await res.json()
  const list: { id?: string; name?: string }[] = Array.isArray(data) ? data : (data.data ?? data.models ?? [])
  return list
    .map((m) => (m.id ?? m.name ?? '').replace(/^models\//, ''))
    .filter(isSupportedChatModel)
    .sort()
}

import type { ContentPart } from '@shared/attachments'

export interface DirectMessage { role: 'system' | 'user' | 'assistant'; content: string | ContentPart[] }

/** Convert OpenAI-style content to Anthropic content blocks (text + base64 images). */
function toAnthropicContent(content: string | ContentPart[]): unknown {
  if (typeof content === 'string') return content
  return content.map((p) => {
    if (p.type === 'text') return { type: 'text', text: p.text }
    const [meta, data] = p.image_url.url.split(',')
    const media_type = meta.match(/data:(.*?);/)?.[1] || 'image/png'
    return { type: 'image', source: { type: 'base64', media_type, data } }
  })
}

export interface DirectSendOptions {
  key: ProviderKey
  model: string
  messages: DirectMessage[]
  signal?: AbortSignal
  temperature?: number
  top_p?: number
  maxTokens?: number
  /** Optional callback fired for each streamed token chunk (enables SSE streaming). */
  onChunk?: (chunk: string, fullText: string) => void
}

/** Send a chat request straight to the provider (streams chunks when onChunk is supplied). */
export async function sendDirectMessage({ key, model, messages, signal, temperature = 0.7, top_p, maxTokens = 4096, onChunk }: DirectSendOptions): Promise<string> {
  const provider = getProvider(key.provider)
  const base = baseUrlOf(key)
  const fail = async (res: Response) => {
    const name = key.label || provider.name
    const msg = await readErrorMessage(res)
    const hint = STATUS_HINTS[res.status] ?? ''
    return new Error(`${name}: ${msg || hint || 'Request failed'} (HTTP ${res.status})${msg && hint ? `. ${hint}` : ''}`)
  }

  if (key.provider === 'anthropic') {
    // Anthropic takes the system prompt separately and needs alternating user/assistant turns.
    const system = messages.filter((m) => m.role === 'system').map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n\n')
    const turns = messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, content: toAnthropicContent(m.content) }))
    const res = await fetch(`${base}/messages`, {
      method: 'POST',
      headers: anthropicHeaders(key.key),
      // Newer Claude models refuse temperature and top_p together, so only temperature is sent.
      body: JSON.stringify({ model, max_tokens: maxTokens, temperature: Math.min(1, Math.max(0, temperature)), ...(system ? { system } : {}), messages: turns }),
      signal,
    })
    if (!res.ok) throw await fail(res)
    const data = await res.json()
    const text = (data.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('')
    if (text && onChunk) onChunk(text, text)
    return text
  }

  const body: Record<string, unknown> = { model, messages }
  // OpenAI reasoning models (o-series, gpt-5) reject temperature/top_p and max_tokens.
  const openaiReasoning = key.provider === 'openai' && /^(o\d|gpt-5)/.test(model)
  if (key.provider === 'openai') body.max_completion_tokens = maxTokens
  else body.max_tokens = maxTokens
  if (!openaiReasoning) {
    body.temperature = temperature
    if (top_p !== undefined) body.top_p = top_p
  }
  if (onChunk) {
    body.stream = true
  }

  const res = await fetch(`${base}/chat/completions`, { method: 'POST', headers: openaiHeaders(key.key), body: JSON.stringify(body), signal })
  if (!res.ok) throw await fail(res)

  // If streaming was requested and the server returned an event stream (or chunked body), read tokens live.
  const contentType = (res.headers.get('content-type') || '').toLowerCase()
  if (onChunk && res.body && !contentType.includes('application/json')) {
    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    let fullText = ''
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() ?? ''
        for (const rawLine of lines) {
          const line = rawLine.trim()
          if (!line || !line.startsWith('data:')) continue
          const payload = line.slice(5).trim()
          if (!payload || payload === '[DONE]') continue
          try {
            const parsed = JSON.parse(payload)
            const delta = parsed?.choices?.[0]?.delta?.content
            if (typeof delta === 'string' && delta.length > 0) {
              fullText += delta
              onChunk(delta, fullText)
            }
          } catch {
            // Ignore malformed/keepalive SSE frames
          }
        }
      }
      // Flush any trailing buffered line
      const tail = buffer.trim()
      if (tail.startsWith('data:')) {
        const payload = tail.slice(5).trim()
        if (payload && payload !== '[DONE]') {
          try {
            const parsed = JSON.parse(payload)
            const delta = parsed?.choices?.[0]?.delta?.content
            if (typeof delta === 'string' && delta.length > 0) {
              fullText += delta
              onChunk(delta, fullText)
            }
          } catch {}
        }
      }
    } finally {
      reader.releaseLock()
    }
    if (!fullText) throw new Error(`${key.label || provider.name}: empty response`)
    return fullText
  }

  const data = await res.json()
  const content = data.choices?.[0]?.message?.content
  if (typeof content !== 'string') throw new Error(`${key.label || provider.name}: empty response`)
  if (onChunk && content) onChunk(content, content)
  return content
}

// ── Multi-Key Auto-Switch / Failover ─────────────────────────────────
// Tracks temporarily exhausted/rate-limited (key, model) pairs so a quota limit on one model
// does not block healthy models on the same key.
const routeCooldownUntil = new Map<string, number>()
const routeCooldownKey = (keyId: string, model: string) => `${keyId}::${normalizeModelKey(model)}`

export interface DirectRoute {
  key: ProviderKey
  model: string
}

/** Find all saved provider keys that can serve `modelId` (pool, direct, or OpenRouter ID). */
export function findMatchingDirectRoutes(modelId: string, providerKeys: ProviderKey[]): DirectRoute[] {
  const targetNorm = normalizeModelKey(modelId)
  const direct = parseDirectModel(modelId)
  const routes: DirectRoute[] = []

  for (const k of providerKeys) {
    const matchedModel = k.models.find(
      (m) => isSupportedChatModel(m) && normalizeModelKey(m) === targetNorm,
    )
    if (matchedModel) {
      routes.push({ key: k, model: matchedModel })
    }
  }

  // If a specific key was pinned via direct:<keyId>:<model>, prefer it first if healthy.
  const now = Date.now()
  routes.sort((a, b) => {
    const aCool = (routeCooldownUntil.get(routeCooldownKey(a.key.id, a.model)) ?? 0) > now ? 1 : 0
    const bCool = (routeCooldownUntil.get(routeCooldownKey(b.key.id, b.model)) ?? 0) > now ? 1 : 0
    if (aCool !== bCool) return aCool - bCool
    if (direct) {
      if (a.key.id === direct.keyId) return -1
      if (b.key.id === direct.keyId) return 1
    }
    return 0
  })

  return routes
}

function getCooldownMs(errorMsg: string): number {
  const m = errorMsg.toLowerCase()
  if (/http 401|http 402|http 403|out of credits|insufficient|billing|quota.*exceeded|key rejected|invalid.*key|api key/.test(m)) {
    return 5 * 60 * 1000 // 5 minutes for exhausted/invalid keys
  }
  if (/http 429|rate limit|resource_exhausted|too many requests|quota/.test(m)) {
    return 60 * 1000 // 60 seconds for rate limits
  }
  if (/http 500|http 502|http 503|http 504|overloaded|high demand|high traffic|timeout|temporarily/.test(m)) {
    return 25 * 1000 // 25 seconds for transient server overload
  }
  return 30 * 1000
}

/** True when the provider says the model itself is gone, so every key will fail the same way. */
export function isModelGoneError(errorMsg: string): boolean {
  return /no longer available|has been (?:deprecated|retired|discontinued)|model .*(?:not found|does not exist)|is not (?:found|supported) for/i.test(errorMsg)
}

/** True when this model can't be used at all (retired, 404, or no key serves it), so retrying it is pointless and the caller should switch models. */
export function isModelUnavailableError(errorMsg: string): boolean {
  return isModelGoneError(errorMsg)
    || /no longer offered|No API key is configured for this model|not available for your key|http 404/i.test(errorMsg)
}

/** True when the model failed due to quota exhaustion, rate limits, or high traffic/overload. */
export function isQuotaOrTrafficError(errorMsg: string): boolean {
  return /http 429|http 503|http 502|http 504|http 402|rate limit|resource_exhausted|quota|too many requests|out of credits|overloaded|high demand|high traffic|temporarily unavailable|try again in a minute|all \d+ api keys/i.test(errorMsg)
}

/** True for short-lived server overload errors worth one quick retry before switching away. */
function isTransientTrafficError(errorMsg: string): boolean {
  return /http 502|http 503|http 504|overloaded|high demand|high traffic|temporarily unavailable|service unavailable/i.test(errorMsg)
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error('Aborted')
      err.name = 'AbortError'
      reject(err)
      return
    }
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(t)
      const err = new Error('Aborted')
      err.name = 'AbortError'
      reject(err)
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** The replacement a provider names in a retirement error, e.g. "...use models/gemini-3.8-flash for...". */
export function replacementModelFrom(errorMsg: string): string | null {
  if (!isModelGoneError(errorMsg)) return null
  const m = errorMsg.match(/\b(?:use|switch to|migrate to)\s+[`'"]?(?:models\/)?([A-Za-z0-9][\w.\-:/]*[A-Za-z0-9])/i)
  return m ? m[1] : null
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError'
}

function shortReason(errorMsg: string): string {
  const m = errorMsg.toLowerCase()
  if (/429|rate limit|resource_exhausted|quota/.test(m)) return 'quota limit reached'
  if (/402|credit|billing/.test(m)) return 'out of credits'
  if (/401|403|rejected|invalid/.test(m)) return 'key rejected'
  if (/503|overloaded|high demand|high traffic/.test(m)) return 'high traffic'
  return 'request failed'
}

/** Pick the best fallback model from available candidates, prioritizing reliable high-quota models. */
export function pickReliableFallbackModel(availableModels: string[]): string | null {
  if (availableModels.length === 0) return null
  const preferredOrder = [
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash',
    'gpt-4o-mini',
    'gpt-4o',
    'deepseek-chat',
    'llama-3.3-70b-versatile',
    'claude-sonnet-4',
    'qwen-plus',
  ]
  for (const target of preferredOrder) {
    const found = availableModels.find((m) => normalizeModelKey(m) === target)
    if (found) return found
  }
  // Prefer non-preview / non-experimental models over preview models that often hit 503/429
  const stable = availableModels.find((m) => !/preview|exp|thinking/i.test(m))
  return stable ?? availableModels[0]
}

export interface AutoSwitchOptions {
  modelId: string
  providerKeys: ProviderKey[]
  messages: DirectMessage[]
  signal?: AbortSignal
  temperature?: number
  top_p?: number
  maxTokens?: number
  /** Optional fallback for OpenRouter / proxy if the model is also available there. */
  openRouterModelId?: string
  openRouterSend?: (orModelId: string) => Promise<string>
  onSwitch?: (info: { from: string; to: string; reason: string }) => void
  /** Optional streaming callback invoked as token chunks arrive. */
  onChunk?: (chunk: string, fullText: string) => void
  /** When false, skip offline Ollama fallback so the caller can try other online models first. Default: true. */
  allowOfflineFallback?: boolean
}

/** Send directly to the local offline Ollama model. */
export async function sendOfflineOllamaMessage({
  model = OFFLINE_MODEL,
  messages,
  signal,
  temperature,
  top_p,
  maxTokens,
  onChunk,
}: Omit<DirectSendOptions, 'key' | 'model'> & { model?: string }): Promise<{ content: string; usedLabel: string }> {
  // Old saved selections used the untagged name, which Ollama can't find.
  if (model === 'iamherebefore/anything-1') model = OFFLINE_MODEL
  const offlineUrl = 'http://127.0.0.1:11434/v1'
  const offlineKey: ProviderKey = {
    id: '__offline_ollama__',
    provider: 'ollama',
    label: 'Offline Local Ollama',
    key: '',
    baseUrl: offlineUrl,
    models: [model],
    addedAt: 0,
  }
  // Desktop app: start the bundled Ollama on demand (returns at once when it's already running).
  const started = await (globalThis as { voidOllama?: { start(): Promise<{ ok: boolean; error?: string }> } })
    .voidOllama?.start().catch(() => null)
  if (started && !started.ok) throw new Error(started.error || 'Could not start Ollama.')
  let content: string
  try {
    content = await sendDirectMessage({
      key: offlineKey,
      model,
      messages,
      signal,
      temperature,
      top_p,
      maxTokens,
      onChunk,
    })
  } catch (err) {
    if (isAbortError(err)) throw err
    const msg = err instanceof Error ? err.message : String(err)
    // If Ollama isn't running yet inside Electron, auto-start it once and retry seamlessly.
    if (/failed to fetch|fetch failed|ECONNREFUSED|NetworkError/i.test(msg)) {
      const ob = typeof window !== 'undefined' ? (window as unknown as { voidOllama?: { start?: () => Promise<{ ok: boolean }> } }).voidOllama : undefined
      if (ob?.start) {
        const started = await ob.start().catch(() => null)
        if (started?.ok) {
          content = await sendDirectMessage({
            key: offlineKey,
            model,
            messages,
            signal,
            temperature,
            top_p,
            maxTokens,
            onChunk,
          })
          return { content, usedLabel: `Offline Local (${model})` }
        }
      }
      throw new Error("Ollama isn't running on 127.0.0.1:11434. Start it in Settings > Apps or with offline_model/run_offline_model.bat.")
    }
    if (/404|not found/i.test(msg)) throw new Error(`Offline model ${model} isn't downloaded yet. Pull it in Settings > Apps, or run: ollama pull ${model}`)
    throw err
  }
  return { content, usedLabel: `Offline Local (${model})` }
}

/**
 * Send a chat request with automatic failover across every configured API key
 * (and OpenRouter fallback, if available) that supports the selected model.
 */
export async function sendWithAutoSwitch({
  modelId,
  providerKeys,
  messages,
  signal,
  temperature,
  top_p,
  maxTokens,
  openRouterModelId,
  openRouterSend,
  onSwitch,
  onChunk,
  allowOfflineFallback = true,
}: AutoSwitchOptions): Promise<{ content: string; usedLabel: string }> {
  type Candidate = { id: string; cooldownKey: string; label: string; run: () => Promise<string>; route?: DirectRoute }
  const candidates: Candidate[] = []

  const directRoutes = findMatchingDirectRoutes(modelId, providerKeys)
  const labelCounts = new Map<string, number>()
  for (const r of directRoutes) {
    const baseLabel = r.key.label || getProvider(r.key.provider).name
    const count = (labelCounts.get(baseLabel) ?? 0) + 1
    labelCounts.set(baseLabel, count)
    const suffix = r.key.key ? ` (${r.key.key.slice(-4)})` : ''
    const displayLabel = count > 1 || directRoutes.filter(x => (x.key.label || getProvider(x.key.provider).name) === baseLabel).length > 1
      ? `${baseLabel}${suffix}`
      : baseLabel
    candidates.push({
      id: r.key.id,
      cooldownKey: routeCooldownKey(r.key.id, r.model),
      label: displayLabel,
      route: r,
      run: () => sendDirectMessage({
        key: r.key,
        model: r.model,
        messages,
        signal,
        temperature,
        top_p,
        maxTokens,
        onChunk,
      }),
    })
  }

  if (openRouterModelId && openRouterSend) {
    const orCooldownKey = routeCooldownKey('__openrouter__', openRouterModelId)
    const orCandidate: Candidate = {
      id: '__openrouter__',
      cooldownKey: orCooldownKey,
      label: 'OpenRouter',
      run: () => openRouterSend(openRouterModelId),
    }
    // If user explicitly picked an OpenRouter ID (not pool:/direct:) and it's not in cooldown, try it first; otherwise use as fallback.
    const isExplicitOR = !parsePoolModel(modelId) && !parseDirectModel(modelId)
    const orCooled = (routeCooldownUntil.get(orCooldownKey) ?? 0) > Date.now()
    if (isExplicitOR && !orCooled) {
      candidates.unshift(orCandidate)
    } else {
      candidates.push(orCandidate)
    }
  }

  if (candidates.length === 0) {
    const requested = parsePoolModel(modelId) || parseDirectModel(modelId)?.model || modelId
    const isExplicitOffline = /anything-1|glm-ocr|deepseek-ocr|ollama/i.test(requested)
    if (!allowOfflineFallback && !isExplicitOffline) {
      throw new Error('No API key is configured for this model.')
    }
    try {
      const offlineModel = isExplicitOffline ? requested : OFFLINE_MODEL
      if (!isExplicitOffline) {
        onSwitch?.({
          from: modelLabel(modelId),
          to: `Offline Ollama (${offlineModel})`,
          reason: 'Using local offline model',
        })
      }
      return await sendOfflineOllamaMessage({
        model: offlineModel,
        messages,
        signal,
        temperature,
        top_p,
        maxTokens,
        onChunk,
      })
    } catch (err) {
      if (isAbortError(err)) throw err
      const detail = err instanceof Error ? err.message : String(err)
      throw new Error(isExplicitOffline ? detail : `No API key is configured for this model, and offline Ollama failed: ${detail}`)
    }
  }

  const errors: string[] = []
  let modelGone = false
  // The provider-named replacement from the first key that reported one; tried only after all keys.
  let goneReplacement: { route: DirectRoute; replacement: string } | null = null
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i]
    let retriedTraffic = false
    for (;;) {
      try {
        const content = await c.run()
        routeCooldownUntil.delete(c.cooldownKey)
        return { content, usedLabel: c.label }
      } catch (err) {
        if (isAbortError(err)) throw err
        const msg = err instanceof Error ? err.message : String(err)

        // If this is the only/last route and it hit a transient 503/high-traffic spike, retry once after a short pause.
        if (!retriedTraffic && isTransientTrafficError(msg) && i === candidates.length - 1) {
          retriedTraffic = true
          await waitMs(850, signal)
          continue
        }

        errors.push(`${c.label}: ${msg}`)

        // "Model unavailable" can differ per key (e.g. an older key still has access), so try
        // every key for this model before giving up on it. The key itself is fine, no cooldown.
        if (c.route && isModelGoneError(msg)) {
          modelGone = true
          if (!goneReplacement) {
            const replacement = replacementModelFrom(msg)
            if (replacement && replacement !== c.route.model) goneReplacement = { route: c.route, replacement }
          }
          const next = candidates[i + 1]
          if (next) onSwitch?.({ from: c.label, to: next.label, reason: 'model unavailable on this key' })
          break
        }

        routeCooldownUntil.set(c.cooldownKey, Date.now() + getCooldownMs(msg))
        const next = candidates[i + 1]
        if (next) {
          onSwitch?.({ from: c.label, to: next.label, reason: shortReason(msg) })
        }
        break
      }
    }
  }

  // All keys for the selected model failed. If the provider named a newer model, try it once
  // on a working key before handing off to the caller's model switch.
  if (goneReplacement) {
    const { route, replacement } = goneReplacement
    const label = route.key.label || getProvider(route.key.provider).name
    try {
      const content = await sendDirectMessage({ key: route.key, model: replacement, messages, signal, temperature, top_p, maxTokens, onChunk })
      onSwitch?.({ from: route.model, to: replacement, reason: 'model retired by provider; pick the new model to skip this step' })
      return { content, usedLabel: `${label} (${replacement})` }
    } catch (err) {
      if (isAbortError(err)) throw err
      errors.push(`${label} (${replacement}): ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  if (modelGone && errors.length > 0) {
    throw new Error(`${modelLabel(modelId)} is no longer available on any of your keys. Pick a newer model. Details: ${errors[errors.length - 1]}`)
  }

  if (allowOfflineFallback) {
    try {
      const offlineModel = OFFLINE_MODEL
      const lastLabel = candidates.length > 0 ? candidates[candidates.length - 1].label : modelLabel(modelId)
      onSwitch?.({
        from: lastLabel,
        to: `Offline Ollama (${offlineModel})`,
        reason: 'All online provider keys exhausted; auto-switched to offline local model',
      })
      return await sendOfflineOllamaMessage({
        model: offlineModel,
        messages,
        signal,
        temperature,
        top_p,
        maxTokens,
        onChunk,
      })
    } catch (offlineErr) {
      if (isAbortError(offlineErr)) throw offlineErr
      errors.push(`Offline Local (${OFFLINE_MODEL}): ${offlineErr instanceof Error ? offlineErr.message : String(offlineErr)}`)
    }
  }

  if (candidates.length === 1) {
    throw new Error(errors[0].replace(/^[^:]+:\s*/, ''))
  }
  throw new Error(
    `All ${candidates.length} API keys for ${modelLabel(modelId)} failed. Last error: ${errors[errors.length - 1]}`,
  )
}
