// Self-check for Filters code protection. Run: npx tsx src/filters/modules.check.ts
import assert from 'node:assert'
import { transformOutsideCode } from './modules'

// Stand-in for the hedge_reducer's line-start capitalization (the one that broke code).
const capEachLine = (s: string) => s.replace(/^\s*([a-z])/gm, (_, l) => l.toUpperCase())

// Code inside a fence must survive untouched; prose around it is still transformed.
const input = 'here is code:\n```python\nfor i in range(5):\n    print("hi")\n```\nthat is all'
const out = transformOutsideCode(input, capEachLine)
assert.ok(out.includes('for i in range(5):'), 'for loop must stay lowercase')
assert.ok(out.includes('print("hi")'), 'print must stay lowercase')
assert.ok(out.startsWith('Here is code:'), 'prose before the fence is still capitalized')
assert.ok(out.includes('That is all'), 'prose after the fence is still capitalized')

// Inline code is protected too.
assert.strictEqual(transformOutsideCode('use `for` here', (s) => s.replace(/for/g, 'FOR')), 'use `for` here')

// No code: behaves like a plain transform.
assert.strictEqual(transformOutsideCode('for x', capEachLine), 'For x')

// The hedge_reducer capitalization must be first-char-only, never per-line (the real bug:
// indented code like `    return ...` got turned into `    Return ...`).
const hedgeCap = (s: string) => s.replace(/^(\s*)([a-z])/, (_, ws, l) => ws + l.toUpperCase())
const pyCode = 'def calculate_bmi(w, h):\n    return w / (h ** 2)\n\nfor i in range(5):\n    print(i)'
const capped = hedgeCap(pyCode)
assert.ok(capped.includes('    return w'), 'indented return must stay lowercase')
assert.ok(capped.includes('for i in range(5):'), 'for must stay lowercase')
assert.ok(capped.includes('    print(i)'), 'print must stay lowercase')
assert.strictEqual(hedgeCap('here is the answer'), 'Here is the answer')
console.log('filters self-check ok')
