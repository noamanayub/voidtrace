/**
 * Per-model system prompts. Each file in this folder is bundled as raw text
 * (webpack asset/source, see frontend/next.config.js) and matched against the
 * model ID (e.g. "anthropic/claude-opus-4.6"). First match wins, so specific
 * patterns come before family fallbacks.
 */
import qwen4Max from './Alibaba/Qwen-4-max.md'
import qwen38 from './Alibaba/qwen-3.8.md'
import qwen37 from './Alibaba/qwen-3.7.md'
import qwenPreferences from './Alibaba/qwen-preferences.md'
import opusV1 from './Anthropic/opus v1.md'
import opusV2 from './Anthropic/opus v2.md'
import sonnetV1 from './Anthropic/sonnet v1.md'
import sonnetV2 from './Anthropic/Sonnet v2.md'
import deepseekV3 from './DeepSeek/deepseek v3.md'
import deepseekV4 from './DeepSeek/deepseek v4.md'
import deepseek41 from './DeepSeek/deepseek-4-1.md'
import deepseek41_1017 from './DeepSeek/deepseekv4.1 and v4.1-1017.md'
import geminiArgon from './Google/Gemini-4-Argon.md'
import geminiCarbon from './Google/Gemini-4-Carbon.md'
import geminiNeon from './Google/Gemini-4-Neon.md'
import geminiHydrogen from './Google/Gemini-Hydrogen.md'
import gemma4 from './Google/gemma4.md'
import longcatAgents from './Meituan/longcat-agents.md'
import museSpark13 from './Meta/Muse spark 1.3.md'
import museSpark13V2 from './Meta/Muse-spark-1-3-v2.md'
import museWonder from './Meta/Muse-wonder.md'
import museAgents from './Meta/muse-ai-AGENTS.md'
import museEmber from './Meta/muse-ember.md'
import mistralLarge4 from './Mistral/Mistral-Large-4.md'
import kimiK2 from './Moonshot AI/kimi-k2.md'
import kimiK3Agents from './Moonshot AI/kimi-k3-agents.md'
import kimiK31 from './Moonshot AI/kimik3.1.md'
import gptOss20b from './OpenAI/gpt-oss-20b.md'
import step5 from './StepFun/Step-5-preview.md'
import hy4Agents from './Tencent/hy4-agents.md'
import mimoAgents from './Xiaomi/mimo-2.6-agents.md'
import glm53Flash from './Zhipu AI/glm-5-3-flash.md'
import glm52 from './Zhipu AI/glm-5.2.md'
import glmZcode52 from './Zhipu AI/glm-zcode-5.2.md'
import glmZcode53Agents from './Zhipu AI/glm-zcode-5.3-AGENTS.md'
import glmZcode53 from './Zhipu AI/glm-zcode-5.3.md'
import glm53Opencode from './Zhipu AI/glm5-3opencode.md'
import grokBuild from './xAI/Grok build.md'
import grok47 from './xAI/grok-4.7.md'
import grokConfig from './xAI/grok-config.txt'

const RULES: [RegExp, string][] = [
  // Alibaba
  [/qwen-?4.*max/, qwen4Max],
  [/qwen-?3\.8/, qwen38],
  [/qwen-?3\.7/, qwen37],
  [/qwen|qwq/, qwenPreferences],
  // Anthropic: v2 for 4.x+ models, v1 for older ones
  [/opus-(4\.\d|[5-9])/, opusV2],
  [/opus/, opusV1],
  [/sonnet-(4\.\d|[5-9])/, sonnetV2],
  [/sonnet/, sonnetV1],
  // DeepSeek
  [/deepseek.*4\.1-1017/, deepseek41_1017],
  [/deepseek.*4[.-]1/, deepseek41],
  [/deepseek.*v?4/, deepseekV4],
  [/deepseek/, deepseekV3],
  // Google
  [/gemini.*argon/, geminiArgon],
  [/gemini.*carbon/, geminiCarbon],
  [/gemini.*neon/, geminiNeon],
  [/gemini.*hydrogen/, geminiHydrogen],
  [/gemma/, gemma4],
  // Meituan
  [/longcat/, longcatAgents],
  // Meta (Muse)
  [/muse.*spark.*1[.-]3/, museSpark13V2],
  [/muse.*spark/, museSpark13],
  [/muse.*wonder/, museWonder],
  [/muse.*ember/, museEmber],
  [/muse/, museAgents],
  // Mistral
  [/mistral/, mistralLarge4],
  // Moonshot
  [/kimi-?k3\.1/, kimiK31],
  [/kimi-?k3/, kimiK3Agents],
  [/kimi/, kimiK2],
  // OpenAI
  [/gpt-oss/, gptOss20b],
  // StepFun / Tencent / Xiaomi
  [/stepfun|step-5/, step5],
  [/tencent|hunyuan|hy-?4/, hy4Agents],
  [/mimo/, mimoAgents],
  // Zhipu
  [/zcode.*5[.-]3.*agent/, glmZcode53Agents],
  [/zcode.*5[.-]3/, glmZcode53],
  [/zcode/, glmZcode52],
  [/opencode/, glm53Opencode],
  [/glm-?5[.-]3.*flash/, glm53Flash],
  [/glm-?5[.-]3/, glm53Opencode],
  [/glm/, glm52],
  // xAI
  [/grok.*(build|code)/, grokBuild],
  [/grok-?4\.7/, grok47],
  [/grok/, grokConfig],
]

export function getModelInstructions(modelId: string): string | undefined {
  const id = modelId.toLowerCase()
  return RULES.find(([re]) => re.test(id))?.[1]
}
