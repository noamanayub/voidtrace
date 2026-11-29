/**
 * Local Offline OCR Client (Ollama)
 *
 * Uses lightweight local OCR vision models (default: `glm-ocr` 0.9B) served by
 * Ollama on http://127.0.0.1:11434 to extract structured Markdown, tables, and
 * LaTeX formulas from images and scanned PDF pages.
 */

export const DEFAULT_OLLAMA_BASE = 'http://127.0.0.1:11434'

/** Preferred local OCR models in priority order (fastest/lightest first). */
export const PREFERRED_OCR_MODELS = [
  'glm-ocr',
  'deepseek-ocr',
  'minicpm-v',
  'qwen2.5vl',
  'llama3.2-vision',
] as const

export interface OcrResult {
  ok: boolean
  text: string
  model?: string
  error?: string
}

/** Detect which local OCR/vision model is installed in Ollama (if running). */
export async function detectLocalOcrModel(baseUrl = DEFAULT_OLLAMA_BASE): Promise<string | null> {
  // Desktop app: start the bundled Ollama on demand so file uploads get OCR without a manual step.
  await (globalThis as { voidOllama?: { start(): Promise<unknown> } }).voidOllama?.start().catch(() => {})
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 1500)
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/tags`, { signal: controller.signal })
    clearTimeout(timer)
    if (!res.ok) return null
    const data = await res.json()
    const names: string[] = (data.models ?? []).map((m: { name?: string; model?: string }) =>
      String(m.name || m.model || '').toLowerCase(),
    )
    for (const pref of PREFERRED_OCR_MODELS) {
      const match = names.find((n) => n === pref || n.startsWith(`${pref}:`))
      if (match) return match
    }
    return null
  } catch {
    return null
  }
}

/** Strip data URL prefix ("data:image/png;base64,...") to raw base64 for Ollama's `images` array. */
function toRawBase64(dataUrlOrBase64: string): string {
  const idx = dataUrlOrBase64.indexOf(',')
  return idx >= 0 ? dataUrlOrBase64.slice(idx + 1) : dataUrlOrBase64
}

/**
 * Run local OCR on a single image (data URL or raw base64) via Ollama `/api/chat`.
 * Preserves tables as Markdown and equations as LaTeX.
 */
export async function runLocalOcr(
  imageDataUrl: string,
  options?: {
    model?: string
    baseUrl?: string
    prompt?: string
    signal?: AbortSignal
  },
): Promise<OcrResult> {
  const baseUrl = (options?.baseUrl || DEFAULT_OLLAMA_BASE).replace(/\/+$/, '')
  const model = options?.model || (await detectLocalOcrModel(baseUrl))
  if (!model) {
    return {
      ok: false,
      text: '',
      error: 'No local OCR model installed in Ollama. Run offline_model/install_ocr_model.bat to install glm-ocr.',
    }
  }

  const prompt =
    options?.prompt ||
    'Text Recognition: Extract all text, tables (as Markdown tables), and mathematical formulas (as LaTeX) from this document image accurately. Preserve reading order and headings. Output only the extracted content.'

  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          {
            role: 'user',
            content: prompt,
            images: [toRawBase64(imageDataUrl)],
          },
        ],
      }),
      signal: options?.signal,
    })

    if (!res.ok) {
      const msg = await res.text().catch(() => `HTTP ${res.status}`)
      return { ok: false, text: '', model, error: `OCR failed (${res.status}): ${msg.slice(0, 200)}` }
    }

    const data = await res.json()
    const text = String(data?.message?.content ?? '').trim()
    return { ok: Boolean(text), text, model }
  } catch (err) {
    return {
      ok: false,
      text: '',
      model,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
