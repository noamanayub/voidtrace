// Self-check: npx tsx backend/src/lib/race.check.ts
import assert from 'node:assert'
import { providerKeyEntries } from './race'

const e = providerKeyEntries([
  { provider: 'openai', key: 'k1', models: ['a', 'b', 'c', 'd', 'e'] },
  { provider: 'anthropic', key: 'k2', models: ['claude'] },
  { provider: 'ollama', key: '', models: ['x'] },          // skipped: caller-chosen URL
  { provider: 'custom', key: 'k', baseUrl: 'http://evil', models: ['x'] }, // skipped
  { provider: 'groq', key: '', models: ['y'] },            // skipped: no key
])
assert.equal(e.length, 5) // 4 openai (capped) + 1 anthropic
assert.equal(e[0].endpoint, 'https://api.openai.com/v1/chat/completions')
assert.equal(e[4].endpoint, 'https://api.anthropic.com/v1/chat/completions')
assert.ok(e.every(x => x.provider === 'direct'))
assert.deepEqual(providerKeyEntries(undefined), [])
console.log('ok')
