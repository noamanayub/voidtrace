/**
 * All-in-One Multimodal RAG Pipeline (inspired by HKUDS RAG-Anything)
 *
 * Implements the core 3-stage RAG-Anything architecture in pure TypeScript so it runs
 * seamlessly inside VoidTrace (Electron + Web) with zero external database dependencies:
 *
 *   Stage 1: Universal Structural Parsing
 *            Breaks documents (PDF, Markdown, CSV/TSV, JSON, Code, OCR'd images) into
 *            typed structural blocks (heading, paragraph, table, equation, code, ocr)
 *            preserving section hierarchy and page provenance.
 *
 *   Stage 2: Structure-Aware Chunking + Dual-Graph Construction
 *            Builds overlapping structural chunks (never splitting tables or code blocks)
 *            and constructs a Dual-Graph:
 *              (a) Lexical/BM25 semantic index over chunks
 *              (b) Cross-Modal Entity Relationship Graph linking text chunks to related
 *                  tables, equations, code blocks, and OCR figures sharing key entities.
 *
 *   Stage 3: Hybrid Intelligent Retrieval
 *            Scores chunks via BM25 + heading/modality boost, then expands top hits via
 *            cross-modal entity graph neighbors so answers spanning text + tables/figures
 *            always retrieve both pieces of evidence together.
 */

export type BlockModality = 'heading' | 'paragraph' | 'table' | 'equation' | 'code' | 'ocr'

export interface StructuralBlock {
  id: string
  modality: BlockModality
  section: string
  page?: number
  content: string
}

export interface RagChunk {
  id: string
  fileName: string
  section: string
  page?: number
  modalities: BlockModality[]
  content: string
  entities: string[]
  tokens: string[]
}

export interface RagDocumentIndex {
  fileName: string
  totalChars: number
  blocks: StructuralBlock[]
  chunks: RagChunk[]
  /** Entity -> chunk IDs for cross-modal graph expansion */
  entityGraph: Record<string, string[]>
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'are', 'was', 'were',
  'been', 'being', 'will', 'would', 'could', 'should', 'into', 'onto', 'upon', 'about',
  'above', 'below', 'between', 'under', 'over', 'then', 'than', 'when', 'where', 'which',
  'while', 'what', 'whose', 'whom', 'your', 'their', 'there', 'these', 'those', 'they',
  'them', 'here', 'just', 'only', 'also', 'very', 'more', 'most', 'some', 'such', 'each',
  'other', 'does', 'doing', 'done', 'make', 'made', 'using', 'used', 'uses', 'file', 'page',
])

/** Tokenize text into normalized lowercase search terms. */
export function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9_]{2,}/g)
  if (!matches) return []
  return matches.filter((t) => !STOPWORDS.has(t))
}

/** Extract salient entity/identifier terms (CamelCase, snake_case, uppercase acronyms, numbers+units, capitalized phrases). */
export function extractEntities(text: string): string[] {
  const found = new Set<string>()
  // Acronyms & technical identifiers (e.g., API, OCR, SQL, GLM-OCR, Qwen2.5, Table 1, Figure 2)
  const patterns = [
    /\b(?:table|fig(?:ure)?|section|equation|eq\.?)\s*\d+[a-z]?\b/gi,
    /\b[A-Z][A-Z0-9_-]{2,}\b/g,
    /\b[a-z]+[A-Z][A-Za-z0-9]*\b/g,
    /\b[a-z]+_[a-z0-9_]+\b/gi,
    /\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/g,
  ]
  for (const re of patterns) {
    const m = text.match(re)
    if (m) {
      for (const item of m) {
        const norm = item.trim().toLowerCase()
        if (norm.length >= 2 && !STOPWORDS.has(norm)) found.add(norm)
      }
    }
  }
  return Array.from(found).slice(0, 40)
}

/** Convert CSV or TSV content into a clean Markdown table block so LLMs read rows/columns accurately. */
export function csvToMarkdownTable(raw: string, maxRows = 120): string {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length === 0) return raw
  const delimiter = lines[0].includes('\t') ? '\t' : ','
  const splitRow = (line: string) =>
    line
      .split(delimiter)
      .map((cell) => cell.trim().replace(/^"|"$/g, '').replace(/\|/g, '\\|'))

  const header = splitRow(lines[0])
  const sep = header.map(() => '---')
  const rows = lines.slice(1, maxRows + 1).map(splitRow)
  const out = [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ]
  if (lines.length - 1 > maxRows) {
    out.push(`... (${lines.length - 1 - maxRows} more rows)`)
  }
  return out.join('\n')
}

/**
 * Stage 1: Parse raw text (or OCR Markdown) into typed structural blocks.
 */
export function parseDocumentBlocks(
  rawText: string,
  fileName: string,
  options?: { isOcr?: boolean },
): StructuralBlock[] {
  const blocks: StructuralBlock[] = []
  let idx = 0
  let currentSection = 'Document'
  let currentPage: number | undefined

  // Handle CSV / TSV directly as structured table blocks
  if (/\.(csv|tsv)$/i.test(fileName)) {
    const mdTable = csvToMarkdownTable(rawText)
    return [
      {
        id: `b-${idx++}`,
        modality: 'table',
        section: fileName,
        content: mdTable,
      },
    ]
  }

  const lines = rawText.split(/\r?\n/)
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Track page markers injected by PDF extractor (e.g., "--- Page 3 ---")
    const pageMatch = trimmed.match(/^---\s*Page\s+(\d+)\s*(?:\(OCR\))?\s*---$/i)
    if (pageMatch) {
      currentPage = Number(pageMatch[1])
      i++
      continue
    }

    // Fenced code blocks
    if (trimmed.startsWith('```')) {
      const buf = [line]
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buf.push(lines[i])
        i++
      }
      if (i < lines.length) {
        buf.push(lines[i])
        i++
      }
      blocks.push({
        id: `b-${idx++}`,
        modality: 'code',
        section: currentSection,
        page: currentPage,
        content: buf.join('\n'),
      })
      continue
    }

    // Display LaTeX equations ($$ ... $$)
    if (trimmed.startsWith('$$')) {
      const buf = [line]
      if (trimmed.length > 2 && trimmed.endsWith('$$')) {
        i++
      } else {
        i++
        while (i < lines.length && !lines[i].trim().endsWith('$$')) {
          buf.push(lines[i])
          i++
        }
        if (i < lines.length) {
          buf.push(lines[i])
          i++
        }
      }
      blocks.push({
        id: `b-${idx++}`,
        modality: 'equation',
        section: currentSection,
        page: currentPage,
        content: buf.join('\n'),
      })
      continue
    }

    // Markdown headings
    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/)
    if (headingMatch) {
      currentSection = headingMatch[1].trim()
      blocks.push({
        id: `b-${idx++}`,
        modality: 'heading',
        section: currentSection,
        page: currentPage,
        content: trimmed,
      })
      i++
      continue
    }

    // Markdown tables (consecutive lines containing '|')
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const buf = [line]
      i++
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        buf.push(lines[i])
        i++
      }
      blocks.push({
        id: `b-${idx++}`,
        modality: 'table',
        section: currentSection,
        page: currentPage,
        content: buf.join('\n'),
      })
      continue
    }

    // Paragraph accumulation (stop at blank line or structural marker)
    const buf = [line]
    i++
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('$$') &&
      !(lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) &&
      !/^---\s*Page\s+\d+/i.test(lines[i].trim())
    ) {
      buf.push(lines[i])
      i++
    }
    blocks.push({
      id: `b-${idx++}`,
      modality: options?.isOcr ? 'ocr' : 'paragraph',
      section: currentSection,
      page: currentPage,
      content: buf.join('\n').trim(),
    })
  }

  return blocks
}

/**
 * Stage 2: Build a structure-aware Dual-Graph RAG index for a document.
 */
export function indexDocumentForRag(
  rawText: string,
  fileName: string,
  options?: { isOcr?: boolean; maxChunkChars?: number },
): RagDocumentIndex {
  const maxChunkChars = options?.maxChunkChars ?? 1200
  const blocks = parseDocumentBlocks(rawText, fileName, { isOcr: options?.isOcr })
  const chunks: RagChunk[] = []
  const entityGraph: Record<string, string[]> = {}

  let bufContent: string[] = []
  let bufModalities = new Set<BlockModality>()
  let bufSection = 'Document'
  let bufPage: number | undefined
  let bufLen = 0
  let chunkIdx = 0

  const flush = () => {
    if (bufContent.length === 0) return
    const content = bufContent.join('\n\n').trim()
    if (!content) {
      bufContent = []
      bufModalities = new Set()
      bufLen = 0
      return
    }
    const id = `${fileName}#c${chunkIdx++}`
    const entities = extractEntities(`${bufSection}\n${content}`)
    const tokens = tokenize(`${bufSection} ${content}`)
    chunks.push({
      id,
      fileName,
      section: bufSection,
      page: bufPage,
      modalities: Array.from(bufModalities),
      content,
      entities,
      tokens,
    })
    for (const ent of entities) {
      if (!entityGraph[ent]) entityGraph[ent] = []
      if (!entityGraph[ent].includes(id)) entityGraph[ent].push(id)
    }
    bufContent = []
    bufModalities = new Set()
    bufLen = 0
  }

  for (const b of blocks) {
    // Keep tables, equations, and code blocks intact; flush before starting a new section or overflowing chunk budget.
    const isAtomicModal = b.modality === 'table' || b.modality === 'equation' || b.modality === 'code'
    const sectionChanged = b.modality === 'heading' && bufLen > 0
    const wouldOverflow = bufLen > 0 && bufLen + b.content.length > maxChunkChars

    if (sectionChanged || wouldOverflow) {
      flush()
    }

    if (bufContent.length === 0) {
      bufSection = b.section
      bufPage = b.page
    }

    // If a single huge paragraph exceeds maxChunkChars, split cleanly on sentence/char boundaries
    if (!isAtomicModal && b.content.length > maxChunkChars * 1.4) {
      for (let start = 0; start < b.content.length; start += maxChunkChars - 150) {
        const slice = b.content.slice(start, start + maxChunkChars)
        bufContent.push(slice)
        bufModalities.add(b.modality)
        bufLen += slice.length
        flush()
        bufSection = b.section
        bufPage = b.page
      }
      continue
    }

    bufContent.push(b.content)
    bufModalities.add(b.modality)
    bufLen += b.content.length

    if (isAtomicModal && bufLen >= maxChunkChars * 0.6) {
      flush()
    }
  }
  flush()

  return {
    fileName,
    totalChars: rawText.length,
    blocks,
    chunks,
    entityGraph,
  }
}

/**
 * Stage 3: Hybrid Intelligent Retrieval (BM25 + Cross-Modal Entity Graph Expansion).
 *
 * Returns a clean, structured context string ready to inject into the LLM prompt.
 * - Small documents (combined <= directThresholdChars) are returned in full with clean headers.
 * - Large documents or multi-file uploads retrieve the top-K relevant chunks PLUS linked
 *   cross-modal neighbors (tables, equations, code, OCR figures) via the entity graph.
 */
export function retrieveRagContext(
  query: string,
  indexes: RagDocumentIndex[],
  options?: {
    directThresholdChars?: number
    maxContextChars?: number
    topK?: number
  },
): string {
  if (indexes.length === 0) return ''

  const directThreshold = options?.directThresholdChars ?? 12_000
  const maxContextChars = options?.maxContextChars ?? 24_000
  const topK = options?.topK ?? 10

  const totalChars = indexes.reduce((sum, idx) => sum + idx.totalChars, 0)
  const allChunks = indexes.flatMap((idx) => idx.chunks)

  // Small upload: preserve 100% of content with structured section/page metadata
  if (totalChars <= directThreshold || allChunks.length <= topK) {
    return indexes
      .map((idx) => {
        const body = idx.chunks
          .map((c) => {
            const loc = [c.section !== 'Document' ? `Section: ${c.section}` : '', c.page ? `Page ${c.page}` : '']
              .filter(Boolean)
              .join(' | ')
            return loc ? `[${loc}]\n${c.content}` : c.content
          })
          .join('\n\n')
        return `\n\n----- Document: ${idx.fileName} (${idx.chunks.length} blocks) -----\n${body}\n----- End of ${idx.fileName} -----`
      })
      .join('')
  }

  // Hybrid BM25 scoring across all chunks
  const queryTokens = tokenize(query)
  const queryEntities = new Set(extractEntities(query))
  const N = allChunks.length
  const avgLen = allChunks.reduce((s, c) => s + c.tokens.length, 0) / Math.max(1, N)

  // Document frequency per query token
  const df = new Map<string, number>()
  for (const qt of new Set(queryTokens)) {
    let count = 0
    for (const c of allChunks) {
      if (c.tokens.includes(qt)) count++
    }
    df.set(qt, count)
  }

  const k1 = 1.5
  const b = 0.75
  const scoreMap = new Map<string, number>()

  for (const c of allChunks) {
    const tf = new Map<string, number>()
    for (const t of c.tokens) tf.set(t, (tf.get(t) ?? 0) + 1)

    let score = 0
    for (const qt of queryTokens) {
      const freq = tf.get(qt) ?? 0
      if (freq === 0) continue
      const docFreq = df.get(qt) ?? 0
      const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1)
      score += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (c.tokens.length / Math.max(1, avgLen)))))
    }

    // Entity match boost
    for (const ent of c.entities) {
      if (queryEntities.has(ent)) score += 2.2
    }

    // Modality boost when query specifically asks about tables, charts, equations, or code
    const qLower = query.toLowerCase()
    if (/table|data|number|row|column|total|sum|csv/.test(qLower) && c.modalities.includes('table')) score += 1.8
    if (/formula|equation|math|calculate|solve/.test(qLower) && c.modalities.includes('equation')) score += 1.8
    if (/code|function|script|error|bug/.test(qLower) && c.modalities.includes('code')) score += 1.5
    if (/image|scan|screenshot|diagram|chart|ocr/.test(qLower) && c.modalities.includes('ocr')) score += 1.5

    scoreMap.set(c.id, score)
  }

  // Merge entity graphs across documents
  const mergedGraph = new Map<string, Set<string>>()
  for (const idx of indexes) {
    for (const [ent, ids] of Object.entries(idx.entityGraph)) {
      let set = mergedGraph.get(ent)
      if (!set) {
        set = new Set<string>()
        mergedGraph.set(ent, set)
      }
      for (const id of ids) set.add(id)
    }
  }

  const chunkById = new Map(allChunks.map((c) => [c.id, c]))

  // Pick top seed chunks
  const ranked = [...allChunks].sort((a, b) => (scoreMap.get(b.id) ?? 0) - (scoreMap.get(a.id) ?? 0))
  const selectedIds = new Set<string>()
  const selected: RagChunk[] = []

  // If query had no lexical overlap (e.g. "summarize this file"), take evenly spaced chunks from start/middle/end
  const topScore = ranked.length > 0 ? (scoreMap.get(ranked[0].id) ?? 0) : 0
  if (topScore <= 0) {
    const step = Math.max(1, Math.floor(allChunks.length / topK))
    for (let i = 0; i < allChunks.length && selected.length < topK; i += step) {
      selected.push(allChunks[i])
      selectedIds.add(allChunks[i].id)
    }
  } else {
    for (const c of ranked) {
      if (selected.length >= topK) break
      selected.push(c)
      selectedIds.add(c.id)

      // Cross-modal graph expansion: pull 1 linked table/equation/ocr/code neighbor sharing an entity
      for (const ent of c.entities) {
        const neighbors = mergedGraph.get(ent)
        if (!neighbors) continue
        for (const nid of neighbors) {
          if (selectedIds.has(nid) || selected.length >= topK + 3) continue
          const neighbor = chunkById.get(nid)
          if (
            neighbor &&
            (neighbor.modalities.includes('table') ||
              neighbor.modalities.includes('equation') ||
              neighbor.modalities.includes('ocr') ||
              neighbor.modalities.includes('code'))
          ) {
            selected.push(neighbor)
            selectedIds.add(nid)
            break
          }
        }
      }
    }
  }

  // Assemble retrieved chunks within maxContextChars, preserving original document order
  const orderIndex = new Map(allChunks.map((c, i) => [c.id, i]))
  selected.sort((a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0))

  const parts: string[] = []
  let usedChars = 0
  for (const c of selected) {
    const loc = [
      `File: ${c.fileName}`,
      c.section !== 'Document' ? `Section: ${c.section}` : '',
      c.page ? `Page ${c.page}` : '',
      `Type: ${c.modalities.join(',')}`,
    ]
      .filter(Boolean)
      .join(' | ')
    const block = `[${loc}]\n${c.content}`
    if (usedChars + block.length > maxContextChars && parts.length > 0) break
    parts.push(block)
    usedChars += block.length
  }

  const fileList = indexes.map((idx) => `${idx.fileName} (${idx.chunks.length} chunks)`).join(', ')
  return `\n\n----- RAG-Anything Retrieved Context (${parts.length}/${allChunks.length} chunks from ${fileList}) -----\n${parts.join('\n\n')}\n----- End of Retrieved Context -----`
}
