/**
 * All-in-One Multimodal File Attachments + RAG-Anything Pipeline + Local OCR
 *
 * - Images: sent as vision parts AND automatically OCR'd via local Ollama (`glm-ocr`)
 *   when available so text-only and offline models can read document images too.
 * - PDFs: extracts text with page markers via pdf.js; automatically renders scanned
 *   image-only pages to canvas and OCRs them with local `glm-ocr` when available.
 * - Text / Code / Markdown / CSV / JSON: parsed into structural blocks and indexed
 *   with a Dual-Graph RAG pipeline (`shared/rag/pipeline.ts`) for hybrid retrieval.
 */

import { indexDocumentForRag, retrieveRagContext, type RagDocumentIndex } from './rag/pipeline'
import { detectLocalOcrModel, runLocalOcr } from './rag/ocr'

export interface Attachment {
  id: string
  kind: 'image' | 'file'
  name: string
  mediaType: string
  /** images only: base64 data URL */
  dataUrl?: string
  /** files & OCR'd images: extracted text/Markdown */
  text?: string
  /** number of characters extracted (for UI chip label) */
  chars?: number
  /** true when text was extracted via local OCR (glm-ocr) */
  ocrUsed?: boolean
  /** name of the local OCR model used, if any */
  ocrModel?: string
  /** RAG-Anything structural dual-graph index for hybrid retrieval */
  ragIndex?: RagDocumentIndex
}

// OpenAI-style content parts; Anthropic is converted from these at send time.
export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024   // keep localStorage and requests sane
export const MAX_TEXT_CHARS = 250_000            // generous cap; RAG retrieves top chunks for large docs
const MAX_OCR_PDF_PAGES = 15

const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|ya?ml|xml|html?|css|js|jsx|ts|tsx|py|rb|go|rs|java|c|cpp|h|cs|php|sh|sql|log|ini|toml|env)$/i

const readAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(r.result as string)
  r.onerror = () => reject(new Error('Could not read file'))
  r.readAsDataURL(file)
})

/** Render a pdf.js page to a PNG data URL in the browser/Electron renderer for local OCR. */
async function renderPdfPageToPng(page: {
  getViewport: (opts: { scale: number }) => { width: number; height: number }
  render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void> }
}): Promise<string | null> {
  if (typeof document === 'undefined') return null
  const viewport = page.getViewport({ scale: 1.8 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  await page.render({ canvasContext: ctx, viewport }).promise
  return canvas.toDataURL('image/png')
}

/** Extract text from a PDF with pdf.js, falling back to local Ollama OCR on scanned pages. */
async function extractPdfWithOcr(file: File): Promise<{ text: string; ocrUsed: boolean; ocrModel?: string }> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`
  const buf = await file.arrayBuffer()
  const doc = await pdfjs.getDocument({ data: buf }).promise

  let ocrModel: string | null | undefined = undefined
  let ocrUsed = false
  let ocrPagesRun = 0
  const out: string[] = []

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    const rawLine = content.items.map((i) => ('str' in i ? i.str : '')).join(' ').trim()

    if (rawLine.length >= 20) {
      out.push(`--- Page ${p} ---\n${rawLine}`)
    } else if (ocrPagesRun < MAX_OCR_PDF_PAGES) {
      // Scanned or image-heavy page: detect local OCR model once and extract text/tables/formulas
      if (ocrModel === undefined) {
        ocrModel = await detectLocalOcrModel()
      }
      if (ocrModel) {
        const png = await renderPdfPageToPng(page as unknown as Parameters<typeof renderPdfPageToPng>[0])
        if (png) {
          const ocr = await runLocalOcr(png, { model: ocrModel })
          ocrPagesRun++
          if (ocr.ok && ocr.text) {
            ocrUsed = true
            out.push(`--- Page ${p} (OCR) ---\n${ocr.text}`)
          }
        }
      } else if (rawLine) {
        out.push(`--- Page ${p} ---\n${rawLine}`)
      }
    }

    if (out.join('\n\n').length > MAX_TEXT_CHARS) break
  }

  return {
    text: out.join('\n\n').slice(0, MAX_TEXT_CHARS).trim(),
    ocrUsed,
    ocrModel: ocrUsed ? (ocrModel ?? undefined) : undefined,
  }
}

/** Turn a picked File into a RAG-indexed Attachment (with automatic local OCR when needed). */
export async function fileToAttachment(file: File): Promise<Attachment> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const isImage = IMAGE_TYPES.includes(file.type)

  if (isImage) {
    if (file.size > MAX_IMAGE_BYTES) throw new Error(`${file.name} is over 8 MB. Use a smaller image.`)
    const dataUrl = await readAsDataUrl(file)
    // Opportunistically extract OCR text via local Ollama (glm-ocr) if installed & running
    let ocrText: string | undefined
    let ocrModel: string | undefined
    let ragIndex: RagDocumentIndex | undefined
    const detected = await detectLocalOcrModel()
    if (detected) {
      const ocr = await runLocalOcr(dataUrl, { model: detected })
      if (ocr.ok && ocr.text) {
        ocrText = ocr.text
        ocrModel = ocr.model
        ragIndex = indexDocumentForRag(ocr.text, file.name, { isOcr: true })
      }
    }
    return {
      id,
      kind: 'image',
      name: file.name,
      mediaType: file.type,
      dataUrl,
      ...(ocrText ? { text: ocrText, chars: ocrText.length, ocrUsed: true, ocrModel, ragIndex } : {}),
    }
  }

  let text: string
  let ocrUsed = false
  let ocrModel: string | undefined

  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdfRes = await extractPdfWithOcr(file)
    text = pdfRes.text
    ocrUsed = pdfRes.ocrUsed
    ocrModel = pdfRes.ocrModel
    if (!text) {
      throw new Error(
        `No readable text in ${file.name} (it appears to be a scanned PDF). Run offline_model/install_ocr_model.bat to install glm-ocr for automatic local OCR.`,
      )
    }
  } else if (file.type.startsWith('text/') || TEXT_EXT.test(file.name) || file.type === 'application/json') {
    text = (await file.text()).slice(0, MAX_TEXT_CHARS)
  } else {
    throw new Error(`${file.name}: unsupported type. Use an image, PDF, or a text/code file.`)
  }

  const ragIndex = indexDocumentForRag(text, file.name, { isOcr: ocrUsed })
  return {
    id,
    kind: 'file',
    name: file.name,
    mediaType: file.type || 'text/plain',
    text,
    chars: text.length,
    ocrUsed,
    ocrModel,
    ragIndex,
  }
}

/**
 * Build the content a model receives for one turn using the RAG-Anything hybrid retriever.
 * - Small files are included in full with structural headers.
 * - Large / multi-file uploads retrieve the top-K relevant chunks plus cross-modal entity neighbors.
 * - Images are passed as vision parts (when includeImages is true) AND their OCR text is included
 *   in the RAG context so text-only / offline models can also read them.
 */
export function buildContent(text: string, attachments: Attachment[] = [], includeImages = true): string | ContentPart[] {
  const ragIndexes: RagDocumentIndex[] = []
  for (const a of attachments) {
    if (a.ragIndex) {
      ragIndexes.push(a.ragIndex)
    } else if (a.text) {
      ragIndexes.push(indexDocumentForRag(a.text, a.name, { isOcr: a.ocrUsed }))
    }
  }

  const ragContext = ragIndexes.length > 0 ? retrieveRagContext(text, ragIndexes) : ''
  const images = includeImages ? attachments.filter((a) => a.kind === 'image' && a.dataUrl) : []
  const fullText = text + ragContext

  if (images.length === 0) return fullText
  return [
    { type: 'text', text: fullText || '(see attached image)' },
    ...images.map((a) => ({ type: 'image_url' as const, image_url: { url: a.dataUrl! } })),
  ]
}

/** True if any turn carries image parts (used to warn before sending to a text-only model). */
export const hasImages = (parts: (string | ContentPart[])[]) =>
  parts.some((c) => Array.isArray(c) && c.some((p) => p.type === 'image_url'))
