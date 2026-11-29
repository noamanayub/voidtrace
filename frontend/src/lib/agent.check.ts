// Self-check for the agent action parser. Run: npx tsx src/lib/agent.check.ts
import assert from 'node:assert'
import { parseAction } from './agent'

assert.deepStrictEqual(parseAction('{"thought":"go","action":"navigate","url":"example.com"}'), { action: 'navigate', url: 'example.com', thought: 'go' })
assert.deepStrictEqual(parseAction('sure: {"action":"click","index":4} done'), { action: 'click', index: 4, thought: undefined })
assert.deepStrictEqual(parseAction('{"action":"type","index":2,"text":"hi"}'), { action: 'type', index: 2, text: 'hi', thought: undefined })
assert.strictEqual(parseAction('{"action":"finish","answer":"42"}').action, 'finish')
assert.throws(() => parseAction('no json here'))
assert.throws(() => parseAction('{"action":"explode"}'))
console.log('agent self-check ok')
