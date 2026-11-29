/**
 * Node entry for the backends. The frontend gets these .md files as raw text via webpack
 * (asset/source); Node needs a loader so the same RULES table in ./index works there too.
 */
import fs from 'node:fs'

const loadText = (m: NodeJS.Module, file: string) => { m.exports = fs.readFileSync(file, 'utf8') }
// .txt is forced: Node would otherwise run it as JavaScript.
require.extensions['.md'] ??= loadText
require.extensions['.txt'] = loadText
const { getModelInstructions } = require('./index') as typeof import('./index')

export { getModelInstructions }

/** Prepend the model's own system prompt (when a file matches its ID) plus its real name to the messages it is sent. */
export function withModelInstructions<M extends { role: string; content: string }>(model: string, messages: M[]): M[] {
  const text = getModelInstructions(model)
  const identity = `If asked which model you are, answer with your exact model ID: ${model}.`
  return [{ role: 'system', content: text ? `${text}

${identity}` : identity } as M, ...messages]
}
