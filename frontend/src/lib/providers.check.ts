// Self-check for model ID parsing: run with `npx tsx src/lib/providers.check.ts`
import assert from 'node:assert'
import {
  directModelId,
  parseDirectModel,
  modelLabel,
  readErrorMessage,
  isModelGoneError,
  isQuotaOrTrafficError,
  pickReliableFallbackModel,
  replacementModelFrom,
  getProvider,
  poolModelId,
} from './providers'

assert.ok(isQuotaOrTrafficError('Google Gemini: Resource exhausted (HTTP 429)'))
assert.ok(isQuotaOrTrafficError('Google Gemini: This model is experiencing high demand (HTTP 503)'))
assert.ok(!isQuotaOrTrafficError('Google Gemini: invalid request syntax (HTTP 400)'))
assert.strictEqual(
  pickReliableFallbackModel(['gemini-3-pro-preview', 'gemini-2.5-flash', 'gemini-2.5-pro']),
  'gemini-2.5-flash',
)

const ollama = getProvider('ollama')
assert.strictEqual(ollama.id, 'ollama')
assert.strictEqual(ollama.baseUrl, 'http://127.0.0.1:11434/v1')
assert.ok(ollama.fallbackModels.includes('iamherebefore/anything-1:3b'))
assert.strictEqual(modelLabel('iamherebefore/anything-1'), 'anything-1')
assert.strictEqual(poolModelId('iamherebefore/anything-1'), 'pool:iamherebefore/anything-1')

const retired = 'Google Gemini: This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.8-flash for the latest features and improvements. (HTTP 404)'
assert.ok(isModelGoneError(retired))
assert.strictEqual(replacementModelFrom(retired), 'gemini-3.8-flash')
assert.strictEqual(replacementModelFrom('Rate limit reached (HTTP 429). Please use a different key'), null)
assert.ok(!isModelGoneError('Key rejected: invalid api key (HTTP 401)'))

const id = directModelId('k1', 'qwen3:8b')
assert.deepStrictEqual(parseDirectModel(id), { keyId: 'k1', model: 'qwen3:8b' })
assert.strictEqual(parseDirectModel('anthropic/claude-opus-4.6'), null)
assert.strictEqual(modelLabel(id), 'qwen3:8b')
assert.strictEqual(modelLabel('google/gemini-2.5-pro'), 'gemini-2.5-pro')
void (async () => {
// Gemini wraps errors in an array; empty bodies must not crash.
const gemini = new Response(JSON.stringify([{ error: { code: 503, message: 'The model is overloaded.' } }]), { status: 503 })
assert.strictEqual(await readErrorMessage(gemini), 'The model is overloaded.')
assert.strictEqual(await readErrorMessage(new Response('', { status: 503 })), '')
assert.strictEqual(await readErrorMessage(new Response('upstream down', { status: 502 })), 'upstream down')
console.log('providers self-check ok')
})()
