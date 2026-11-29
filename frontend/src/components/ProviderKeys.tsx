'use client'

import { useState } from 'react'
import { v4 as uuidv4 } from 'uuid'
import { Plus, Trash2, Eye, EyeOff, Loader2, ExternalLink } from 'lucide-react'
import { useStore } from '@/store'
import { toast } from '@/lib/toast'
import { PROVIDERS, getProvider, fetchProviderModels, poolModelId, type ProviderId } from '@/lib/providers'

const inputCls = 'w-full px-3 py-2.5 text-sm bg-theme-dim border border-theme-primary rounded-lg focus:outline-none focus:border-theme-brand/60'

/** Settings → API Keys: add any number of provider keys; each one adds its models to the picker. */
export function ProviderKeys() {
  const { providerKeys, addProviderKey, removeProviderKey, setDefaultModel } = useStore()
  const [adding, setAdding] = useState(false)
  const [provider, setProvider] = useState<ProviderId>('anthropic')
  const [label, setLabel] = useState('')
  const [key, setKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const def = getProvider(provider)
  const isOllama = provider === 'ollama'
  const isCustom = provider === 'custom' || isOllama
  const canSave = (isOllama || (isCustom ? baseUrl.trim() : key.trim())) && !saving

  const reset = () => {
    setAdding(false); setLabel(''); setKey(''); setBaseUrl(''); setShowKey(false); setError('')
  }

  const save = async () => {
    setSaving(true); setError(''); setNotice('')
    const entry = { provider, key: key.trim(), baseUrl: isCustom ? baseUrl.trim() : undefined }
    let models: string[]
    let note = ''
    try {
      models = await fetchProviderModels(entry)
      if (models.length === 0) throw new Error('This key returned no chat models.')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      // A rejected key is not saved; a network/CORS failure still saves with the default list.
      if (msg.startsWith('Key rejected') || def.fallbackModels.length === 0) {
        setError(msg); setSaving(false); return
      }
      models = def.fallbackModels
      note = ` Live model list unavailable (${msg}), showing defaults.`
    }
    const id = uuidv4()
    addProviderKey({ id, provider, label: label.trim() || def.name, key: entry.key, baseUrl: entry.baseUrl, models, addedAt: Date.now() })
    setDefaultModel(poolModelId(models[0]))
    setNotice(`Saved. ${models.length} models added (auto-switch across matching API keys enabled).${note}`)
    setSaving(false)
    reset()
  }

  return (
    <div className="border-t border-theme-primary pt-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold">Other providers</h3>
          <p className="text-sm theme-secondary mt-1">
            Use your own keys for Claude, OpenAI, Gemini, DeepSeek, Kimi, Grok, Mistral, Qwen, Zhipu GLM, Meta Llama, StepFun, Tencent Hunyuan, Xiaomi MiMo, Meituan LongCat, and more.
          </p>
        </div>
        {!adding && (
          <button
            onClick={() => { setAdding(true); setNotice('') }}
            className="hacker-btn flex-shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium hover:opacity-90"
            style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
          >
            <Plus className="w-4 h-4" /> Add API key
          </button>
        )}
      </div>

      {notice && <p className="text-xs" style={{ color: 'var(--brand)' }} role="status">{notice}</p>}

      {adding && (
        <div className="p-4 rounded-xl bg-theme-accent/40 border border-theme-primary space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs theme-secondary space-y-1 block">
              <span>Provider</span>
              <select value={provider} onChange={(e) => { setProvider(e.target.value as ProviderId); setError('') }} className={inputCls}>
                {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="text-xs theme-secondary space-y-1 block">
              <span>Name (optional)</span>
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={def.name} className={inputCls} />
            </label>
          </div>

          {isCustom && (
            <label className="text-xs theme-secondary space-y-1 block">
              <span>Base URL {isOllama && '(defaults to http://127.0.0.1:11434/v1)'}</span>
              <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={isOllama ? 'http://127.0.0.1:11434/v1' : 'http://localhost:11434/v1'} className={inputCls} />
            </label>
          )}

          <label className="text-xs theme-secondary space-y-1 block">
            <span className="flex items-center justify-between">
              API key {isOllama && <span className="theme-muted text-[10px] font-normal">(Optional for local Ollama)</span>}
              {def.keyUrl && (
                <a href={def.keyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
                  Get a key <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </span>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && canSave) save() }}
                placeholder={def.placeholder}
                autoComplete="off"
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 theme-secondary"
                aria-label={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}

          <div className="flex justify-end gap-2">
            <button onClick={reset} className="px-4 py-2 rounded-lg text-sm hover:bg-theme-accent transition-colors">Cancel</button>
            <button
              onClick={save}
              disabled={!canSave}
              className="hacker-btn inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
            >
              {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Checking key</> : 'Save'}
            </button>
          </div>
        </div>
      )}

      {providerKeys.length > 0 && (
        <ul className="space-y-2">
          {providerKeys.map((k) => (
            <li key={k.id} className="flex items-center gap-3 px-4 py-3 rounded-xl bg-theme-dim border border-theme-primary">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{k.label}</div>
                <div className="text-xs theme-secondary truncate">
                  {getProvider(k.provider).name} · {k.key ? `••••${k.key.slice(-4)}` : 'no key'} · {k.models.length} models
                </div>
              </div>
              {confirmId === k.id ? (
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    onClick={() => setConfirmId(null)}
                    className="px-3 py-1.5 rounded-lg text-xs hover:bg-theme-accent transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => { removeProviderKey(k.id); setConfirmId(null); toast(`Removed ${k.label}`) }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmId(k.id)}
                  className="p-2 rounded-lg theme-secondary hover:text-red-400 hover:bg-theme-accent transition-colors"
                  aria-label={`Remove ${k.label}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
