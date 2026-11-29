/**
 * AI-generated short session titles (2 to 5 words) based on the chat exchange.
 * Runs asynchronously in the background after the first turn completes.
 */

import { sendWithAutoSwitch, type ProviderKey } from './providers'

/** Clean raw model output into a short, crisp sidebar title. */
export function sanitizeTitle(raw: string): string {
  const firstLine = (raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean) || ''

  const cleaned = firstLine
    .replace(/[*_`~]/g, '')
    .replace(/^["'#\-\s]+/, '')
    .replace(/^title\s*:\s*/i, '')
    .replace(/^["'#\-\s]+/, '')
    .replace(/["'.\-:;!?\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (!cleaned) return ''
  const words = cleaned.split(' ').slice(0, 6)
  const joined = words.join(' ')
  return joined.length > 44 ? `${joined.slice(0, 41).trim()}...` : joined
}

/** Deterministic local fallback title if the AI title call fails. */
export function fallbackShortTitle(userMessage: string): string {
  const words = userMessage
    .replace(/[`*_#>\[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 5)
  const raw = words.join(' ')
  if (!raw) return 'New Chat'
  const titled = raw.charAt(0).toUpperCase() + raw.slice(1)
  return titled.length > 42 ? `${titled.slice(0, 39).trim()}...` : titled
}

export interface GenerateTitleOptions {
  userMessage: string
  assistantReply: string
  modelId: string
  providerKeys: ProviderKey[]
  openRouterModelId?: string
  openRouterSend?: (orModelId: string, messages: { role: 'system' | 'user' | 'assistant'; content: string }[]) => Promise<string>
}

/**
 * Ask the active AI model to generate a concise 2 to 5 word session title.
 * Never throws; falls back to `fallbackShortTitle` on any failure.
 */
export async function generateChatTitle({
  userMessage,
  assistantReply,
  modelId,
  providerKeys,
  openRouterModelId,
  openRouterSend,
}: GenerateTitleOptions): Promise<string> {
  const snippetUser = userMessage.slice(0, 400)
  const snippetAssistant = assistantReply.slice(0, 400)

  const titleMessages = [
    {
      role: 'system' as const,
      content:
        'You generate ultra-short chat session titles. Reply with ONLY a clean 2 to 5 word title summarizing the topic. No quotes, no markdown, no emojis, no trailing punctuation.',
    },
    {
      role: 'user' as const,
      content: `User: ${snippetUser}\n\nAssistant: ${snippetAssistant}\n\nShort title (2-5 words):`,
    },
  ]

  try {
    const { content } = await sendWithAutoSwitch({
      modelId,
      providerKeys,
      messages: titleMessages,
      temperature: 0.3,
      maxTokens: 28,
      openRouterModelId,
      openRouterSend: openRouterModelId && openRouterSend
        ? (orId) => openRouterSend(orId, titleMessages)
        : undefined,
      allowOfflineFallback: true,
    })
    const clean = sanitizeTitle(content)
    if (clean && clean.length >= 2) return clean
  } catch {
    // Non-critical background feature: fall back silently
  }

  return fallbackShortTitle(userMessage)
}
