// Live check (needs Ollama + glm-ocr running): npx tsx shared/rag/ocr.check.ts <image.png>
import fs from 'node:fs'
import { detectLocalOcrModel, runLocalOcr } from './ocr'

async function main() {
  console.log('DETECTED:', await detectLocalOcrModel())
  const t = Date.now()
  const r = await runLocalOcr('data:image/png;base64,' + fs.readFileSync(process.argv[2]).toString('base64'))
  console.log('OK:', r.ok, 'MODEL:', r.model, 'SECS:', ((Date.now() - t) / 1000).toFixed(1))
  console.log('TEXT:', r.text || r.error)
}
main()
