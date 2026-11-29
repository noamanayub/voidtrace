// Self-check for RAG-Anything multimodal pipeline: run with `npx tsx shared/rag/pipeline.check.ts`
import assert from 'node:assert'
import { indexDocumentForRag, retrieveRagContext, csvToMarkdownTable } from './pipeline'

// 1. CSV to Markdown table conversion
const mdTable = csvToMarkdownTable('Model,Params,Speed\nglm-ocr,0.9B,Fast\ndeepseek-ocr,3B,Medium')
assert.ok(mdTable.includes('| Model | Params | Speed |'))
assert.ok(mdTable.includes('| glm-ocr | 0.9B | Fast |'))

// 2. Multimodal document indexing (headings, paragraphs, tables, equations) + Cross-modal retrieval
const sampleDoc = [
  '--- Page 1 ---',
  '# Revenue Overview',
  'Project VoidTrace achieved strong adoption across desktop users in Q4. See Table 1 for breakdown.',
  '',
  '| Quarter | Users | Growth |',
  '| --- | --- | --- |',
  '| Q3 | 1200 | 40% |',
  '| Q4 | 3800 | 216% |',
  '',
  '--- Page 2 ---',
  '# Mathematical Formula',
  'The VoidTrace growth ratio is defined as:',
  '$$G = \\frac{U_{Q4} - U_{Q3}}{U_{Q3}}$$',
  '',
  '# Unrelated Appendix',
  'Filler text about weather and gardening. '.repeat(400),
].join('\n')

const idx = indexDocumentForRag(sampleDoc, 'report.md', { maxChunkChars: 600 })
assert.ok(idx.blocks.some((b) => b.modality === 'table'), 'Expected table block')
assert.ok(idx.blocks.some((b) => b.modality === 'equation'), 'Expected equation block')
assert.ok(idx.chunks.length >= 4, 'Expected multiple chunks')

// Querying about Q4 revenue table should retrieve the table chunk and skip unrelated filler
const ctx = retrieveRagContext('What was the Q4 Users and Growth in the table?', [idx], {
  directThresholdChars: 1000,
  topK: 3,
})
assert.ok(ctx.includes('RAG-Anything Retrieved Context'))
assert.ok(ctx.includes('| Q4 | 3800 | 216% |'), 'Expected Q4 table row in retrieved context')
assert.ok(!ctx.includes('weather and gardening'), 'Expected unrelated appendix to be filtered out')

console.log('rag pipeline self-check ok')
