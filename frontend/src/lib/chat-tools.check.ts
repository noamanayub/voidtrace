// Self-check for the desktop tool-call parser. Run: npx tsx src/lib/chat-tools.check.ts
import assert from 'node:assert'
import { parseToolCalls, stripToolCalls, lineDiff } from './chat-tools'

// New file: every line is an addition.
assert.deepStrictEqual(lineDiff('', 'a\nb').map((r) => r.type), ['add', 'add'])
// A one-line change inside unchanged context: middle line replaced, outer lines kept.
assert.deepStrictEqual(lineDiff('a\nb\nc', 'a\nB\nc'), [
  { type: 'same', text: 'a' },
  { type: 'del', text: 'b' },
  { type: 'add', text: 'B' },
  { type: 'same', text: 'c' },
])
// Identical text: no changes.
assert.ok(lineDiff('x\ny', 'x\ny').every((r) => r.type === 'same'))

assert.deepStrictEqual(parseToolCalls('<tool_call>{"tool":"file_list","path":"."}</tool_call>'), [{ tool: 'file_list', input: { path: '.' } }])
assert.deepStrictEqual(parseToolCalls('<tool_code>{"tool":"change_dir","path":"D:\\\\x"}</tool_code>'), [{ tool: 'change_dir', input: { path: 'D:\\x' } }])
assert.deepStrictEqual(parseToolCalls('<tool_call>{"name":"make_dir","path":"a/b"}</tool_call>'), [{ tool: 'make_dir', input: { path: 'a/b' } }])

// A model inventing its own results: only the call before the fake result runs.
const fake = 'Listing.\n<tool_code>{"tool":"file_list","path":"D:\\\\J"}</tool_code>\n<tool_result>{"files":["model_A.txt"]}</tool_result>\nNow reading.\n<tool_code>{"tool":"file_read","path":"model_A.txt"}</tool_code>'
assert.deepStrictEqual(parseToolCalls(fake).map((c) => c.tool), ['file_list'])
assert.strictEqual(stripToolCalls(fake), 'Listing.')

assert.deepStrictEqual(parseToolCalls('<tool_call>{"tool":"rm_rf"}</tool_call>'), [])
assert.deepStrictEqual(parseToolCalls('<tool_call>not json</tool_call>'), [])
console.log('chat-tools self-check ok')
