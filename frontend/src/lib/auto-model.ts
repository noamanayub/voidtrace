/** Select a configured model by task fit. Safety behavior is not a routing signal. */
export function chooseAutoModel(prompt: string, availableModels: string[]): string | null {
  if (availableModels.length === 0) return null

  const text = prompt.toLowerCase()
  const has = (pattern: RegExp) => pattern.test(text)
  const preferences = has(/\b(code|coding|debug|typescript|javascript|python|sql|program|compile|bug|api)\b/)
    ? ['qwen/qwen3-coder', 'x-ai/grok-code-fast-1', 'qwen/qwen-2.5-coder-32b-instruct', 'openai/gpt-5.2']
    : has(/\b(prove|proof|derive|reason|analy[sz]e|architecture|compare|trade-?off|complex|step by step)\b/)
      ? ['google/gemini-3.1-pro-preview', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-r1', 'openai/gpt-5.2']
      : has(/\b(summarize|summary|translate|rewrite|quick|brief|simple)\b/)
        ? ['google/gemini-3-flash-preview', 'x-ai/grok-4.1-fast', 'deepseek/deepseek-chat', 'openai/gpt-4o']
        : ['anthropic/claude-sonnet-4.6', 'google/gemini-2.5-flash', 'openai/gpt-4o', 'deepseek/deepseek-v3.2']

  for (const preferred of preferences) {
    if (availableModels.includes(preferred)) return preferred
  }

  // Direct provider model IDs are namespaced by key; match the task preference
  // against their underlying model names when no OpenRouter option is available.
  const preferredTerms = preferences.map(id => id.split('/').pop()!.replace(/[-.]/g, ''))
  return availableModels.find(model => {
    const normalized = model.toLowerCase().replace(/[-._]/g, '')
    return preferredTerms.some(term => normalized.includes(term))
  }) ?? availableModels[0]
}
