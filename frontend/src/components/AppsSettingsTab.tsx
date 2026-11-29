'use client'

import { useState, useEffect, useCallback } from 'react'
import { OFFLINE_MODEL } from '@/lib/providers'
import { useStore, type AllowedApp } from '@/store'
import { getAppsBridge, getRuntimesBridge, getOllamaBridge, type DetectedRuntime } from '@/lib/chat-tools'
import { toast } from '@/lib/toast'
import {
  AppWindow,
  Plus,
  Trash2,
  RefreshCw,
  FolderSearch,
  Play,
  Terminal,
  CheckCircle2,
  XCircle,
  ToggleLeft,
  ToggleRight,
  HardDrive,
  Cpu,
  Download,
  Check,
  AlertCircle
} from 'lucide-react'

export function AppsSettingsTab() {
  const { allowedApps, addAllowedApp, toggleAllowedApp, removeAllowedApp } = useStore()
  const [scanningApps, setScanningApps] = useState(false)
  const [scanningRuntimes, setScanningRuntimes] = useState(false)
  const [runtimes, setRuntimes] = useState<DetectedRuntime[]>([])
  const [customName, setCustomName] = useState('')
  const [customPath, setCustomPath] = useState('')
  const [customArgs, setCustomArgs] = useState('')

  // Offline Ollama status
  const [checkingOllama, setCheckingOllama] = useState(false)
  const [startingOllama, setStartingOllama] = useState(false)
  const [pullingModel, setPullingModel] = useState(false)
  const [ollamaStatus, setOllamaStatus] = useState<{
    installed: boolean
    binaryPath: string | null
    running: boolean
    offlineDir: string
    installedModels: string[]
    offlineFiles: string[]
  } | null>(null)

  const appsBridge = getAppsBridge()
  const runtimesBridge = getRuntimesBridge()
  const ollamaBridge = getOllamaBridge()
  const isDesktop = !!(appsBridge || runtimesBridge || ollamaBridge)

  const checkOllama = useCallback(async () => {
    const ob = getOllamaBridge()
    if (!ob) return
    setCheckingOllama(true)
    try {
      const res = await ob.status()
      setOllamaStatus(res)
    } catch {
      toast('Could not query local Ollama status')
    } finally {
      setCheckingOllama(false)
    }
  }, [])

  const startOllama = async () => {
    const ob = getOllamaBridge()
    if (!ob) return
    setStartingOllama(true)
    try {
      const res = await ob.start()
      if (res.ok) {
        toast(res.message || 'Ollama service started')
        await checkOllama()
      } else {
        toast(res.error || 'Failed to start Ollama')
      }
    } catch (e) {
      toast(`Error: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setStartingOllama(false)
    }
  }

  const pullOfflineModel = async (model = OFFLINE_MODEL) => {
    const ob = getOllamaBridge()
    if (!ob) return
    setPullingModel(true)
    toast(`Pulling ${model} into offline_model directory...`)
    try {
      const res = await ob.pull(model)
      if (res.ok) {
        toast(`Model ${model} installed successfully in offline_model!`)
        await checkOllama()
      } else {
        toast(`Pull failed: ${res.error || res.stderr || 'Unknown error'}`)
      }
    } catch (e) {
      toast(`Error: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setPullingModel(false)
    }
  }

  const scanRuntimes = useCallback(async () => {
    const rb = getRuntimesBridge()
    if (!rb) return
    setScanningRuntimes(true)
    try {
      const list = await rb.detect()
      setRuntimes(list)
    } catch {
      toast('Could not scan compilers & interpreters')
    } finally {
      setScanningRuntimes(false)
    }
  }, [])

  const scanInstalledApps = useCallback(async () => {
    const ab = getAppsBridge()
    if (!ab) return
    setScanningApps(true)
    try {
      const found = await ab.detect()
      let added = 0
      const existingPaths = new Set(useStore.getState().allowedApps.map((a) => a.path.toLowerCase()))
      for (const item of found) {
        if (!existingPaths.has(item.path.toLowerCase())) {
          addAllowedApp({
            id: item.id,
            name: item.name,
            path: item.path,
            category: item.category,
            enabled: false,
          })
          added += 1
        }
      }
      toast(added > 0 ? `Found ${added} new installed app${added === 1 ? '' : 's'}` : 'All detected system apps are already listed')
    } catch {
      toast('Could not scan installed apps')
    } finally {
      setScanningApps(false)
    }
  }, [addAllowedApp])

  useEffect(() => {
    if (runtimesBridge) {
      scanRuntimes()
    }
    if (ollamaBridge) {
      checkOllama()
    }
    if (appsBridge && allowedApps.length === 0) {
      scanInstalledApps()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleBrowse = async () => {
    const ab = getAppsBridge()
    if (!ab) return
    const res = await ab.pick()
    if (res.ok && res.path) {
      setCustomPath(res.path)
      if (!customName.trim() && res.name) {
        setCustomName(res.name)
      }
    }
  }

  const handleAddCustom = () => {
    const name = customName.trim()
    const path = customPath.trim()
    if (!name || !path) return
    const app: AllowedApp = {
      id: `custom-${Date.now().toString(36)}`,
      name,
      path,
      args: customArgs.trim() || undefined,
      category: 'Custom',
      enabled: true,
    }
    addAllowedApp(app)
    setCustomName('')
    setCustomPath('')
    setCustomArgs('')
    toast(`Added ${name} to allowed apps`)
  }

  const handleTestLaunch = async (app: AllowedApp) => {
    const ab = getAppsBridge()
    if (!ab) return
    const res = await ab.launch(app.path, app.args)
    if (res.ok) toast(`Launched ${app.name}`)
    else toast(`Failed to launch ${app.name}: ${res.error || 'unknown error'}`, 4000)
  }

  if (!isDesktop) {
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <AppWindow className="w-5 h-5" style={{ color: 'var(--brand)' }} />
          System Apps & Runtimes
        </h3>
        <div className="p-4 rounded-xl bg-theme-dim border border-theme-primary text-sm theme-secondary">
          System app integration, local compilers/interpreters, and offline model runners are only available in the VoidTrace Electron desktop app.
        </div>
      </div>
    )
  }

  const enabledCount = allowedApps.filter((a) => a.enabled).length

  return (
    <div className="space-y-8">
      {/* ── Section 1: Connected System Apps ── */}
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <AppWindow className="w-5 h-5" style={{ color: 'var(--brand)' }} />
              Connected System Apps
            </h3>
            <p className="text-sm theme-secondary mt-1">
              Choose which desktop software the agent is allowed to open, focus, and interact with.
              Only toggled-ON apps ({enabledCount} enabled) are accessible to the agent.
            </p>
          </div>
          <button
            type="button"
            onClick={scanInstalledApps}
            disabled={scanningApps}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-theme-dim border border-theme-primary hover:bg-theme-accent transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanningApps ? 'animate-spin' : ''}`} />
            {scanningApps ? 'Scanning...' : 'Scan Installed Apps'}
          </button>
        </div>

        {/* Add Custom App */}
        <div className="p-4 rounded-xl bg-theme-dim/80 border border-theme-primary space-y-3">
          <div className="text-xs font-medium theme-secondary">Add custom application</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="App name (e.g. Blender, OBS)"
              className="px-3 py-2 text-sm rounded-lg bg-theme-bg border border-theme-primary focus:outline-none focus:border-theme-brand/60"
            />
            <input
              value={customArgs}
              onChange={(e) => setCustomArgs(e.target.value)}
              placeholder="Default args (optional)"
              className="px-3 py-2 text-sm rounded-lg bg-theme-bg border border-theme-primary focus:outline-none focus:border-theme-brand/60"
            />
          </div>
          <div className="flex gap-2">
            <input
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
              placeholder="Executable path (e.g. C:\Program Files\...\app.exe)"
              className="flex-1 min-w-0 px-3 py-2 text-sm font-mono rounded-lg bg-theme-bg border border-theme-primary focus:outline-none focus:border-theme-brand/60"
            />
            <button
              type="button"
              onClick={handleBrowse}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-theme-accent hover:opacity-90 transition-opacity"
            >
              <FolderSearch className="w-4 h-4" />
              Browse
            </button>
            <button
              type="button"
              onClick={handleAddCustom}
              disabled={!customName.trim() || !customPath.trim()}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg text-xs font-medium hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </div>
        </div>

        {/* App list */}
        {allowedApps.length === 0 ? (
          <div className="p-4 rounded-xl bg-theme-dim border border-theme-primary text-xs theme-secondary text-center">
            No apps added yet. Click &ldquo;Scan Installed Apps&rdquo; or browse for an executable above.
          </div>
        ) : (
          <div className="space-y-2">
            {allowedApps.map((app) => (
              <div
                key={app.id}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
                  app.enabled
                    ? 'bg-theme-dim border-theme-brand/40'
                    : 'bg-theme-dim/50 border-theme-primary/20 opacity-75'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleAllowedApp(app.id)}
                  className="flex-shrink-0"
                  aria-label={app.enabled ? `Disable ${app.name}` : `Enable ${app.name}`}
                  title={app.enabled ? 'Agent can open & use this app' : 'Click to allow agent to use this app'}
                >
                  {app.enabled ? (
                    <ToggleRight className="w-7 h-7" style={{ color: 'var(--brand)' }} />
                  ) : (
                    <ToggleLeft className="w-7 h-7 theme-secondary" />
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium truncate">{app.name}</span>
                    {app.category && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-theme-accent theme-secondary">
                        {app.category}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono theme-secondary truncate">{app.path}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleTestLaunch(app)}
                  className="p-1.5 rounded-lg theme-secondary hover:theme-primary hover:bg-theme-accent transition-colors"
                  title={`Test launch ${app.name}`}
                  aria-label={`Test launch ${app.name}`}
                >
                  <Play className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeAllowedApp(app.id)}
                  className="p-1.5 rounded-lg theme-secondary hover:text-red-400 hover:bg-theme-accent transition-colors"
                  title={`Remove ${app.name}`}
                  aria-label={`Remove ${app.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Section 2: Compilers & Interpreters ── */}
      <div className="border-t border-theme-primary pt-6 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <Terminal className="w-5 h-5" style={{ color: 'var(--brand)' }} />
              Compilers & Interpreters
            </h3>
            <p className="text-sm theme-secondary mt-1">
              Detected local runtimes that the agent (and chat code blocks) can use to execute Python, Node.js, TypeScript, C/C++, Java, Go, Rust, and more.
            </p>
          </div>
          <button
            type="button"
            onClick={scanRuntimes}
            disabled={scanningRuntimes}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-theme-dim border border-theme-primary hover:bg-theme-accent transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanningRuntimes ? 'animate-spin' : ''}`} />
            {scanningRuntimes ? 'Checking...' : 'Re-scan Runtimes'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {runtimes.map((rt) => (
            <div
              key={rt.id}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border ${
                rt.installed
                  ? 'bg-theme-dim border-green-500/30'
                  : 'bg-theme-dim/40 border-theme-primary/15 opacity-55'
              }`}
            >
              {rt.installed ? (
                <CheckCircle2 className="w-4 h-4 text-green-400 flex-shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 theme-secondary flex-shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{rt.name}</span>
                  <span className="text-[10px] font-mono theme-secondary">{rt.extensions.join(' ')}</span>
                </div>
                <div className="text-[11px] font-mono theme-secondary truncate">
                  {rt.installed ? rt.version : 'Not installed'}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Section 3: Offline Models (Ollama Failover) ── */}
      <div className="border-t border-theme-primary pt-6 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <HardDrive className="w-5 h-5" style={{ color: 'var(--brand)' }} />
              Offline Models & Automatic Key Failover
            </h3>
            <p className="text-sm theme-secondary mt-1">
              If all online API keys are exhausted, rate-limited, or offline, VoidTrace automatically falls back to your local offline model to complete tasks uninterrupted.
            </p>
          </div>
          <button
            type="button"
            onClick={checkOllama}
            disabled={checkingOllama}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-theme-dim border border-theme-primary hover:bg-theme-accent transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingOllama ? 'animate-spin' : ''}`} />
            {checkingOllama ? 'Checking...' : 'Refresh Status'}
          </button>
        </div>

        <div className="p-4 rounded-xl bg-theme-dim border border-theme-primary space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <div className="text-xs theme-secondary">Ollama Service</div>
              <div className="flex items-center gap-2">
                {ollamaStatus?.running ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-green-400 font-medium">
                    <CheckCircle2 className="w-4 h-4" /> Running (127.0.0.1:11434)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-amber-400 font-medium">
                    <AlertCircle className="w-4 h-4" /> {ollamaStatus?.installed ? 'Stopped' : 'Not installed'}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-xs theme-secondary">Storage Directory</div>
              <div className="text-xs font-mono theme-primary truncate" title={ollamaStatus?.offlineDir || 'offline_model'}>
                {ollamaStatus?.offlineDir ? 'offline_model' : 'd:\\JailBreak\\offline_model'}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-xs theme-secondary">Offline Model</div>
              <div className="text-xs font-mono text-cyan-400 truncate">
                {OFFLINE_MODEL}
              </div>
            </div>
          </div>

          <div className="pt-2 flex items-center gap-2 flex-wrap">
            {!ollamaStatus?.running && ollamaStatus?.installed && (
              <button
                type="button"
                onClick={startOllama}
                disabled={startingOllama}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-green-500/20 text-green-300 border border-green-500/40 hover:bg-green-500/30 transition-colors disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {startingOllama ? 'Starting...' : 'Start Ollama Service'}
              </button>
            )}

            <button
              type="button"
              onClick={() => pullOfflineModel(OFFLINE_MODEL)}
              disabled={pullingModel || !ollamaStatus?.installed}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-theme-accent border border-theme-primary hover:opacity-90 transition-opacity disabled:opacity-50"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
            >
              <Download className={`w-3.5 h-3.5 ${pullingModel ? 'animate-bounce' : ''}`} />
              {pullingModel ? 'Pulling Model...' : `Pull ${OFFLINE_MODEL}`}
            </button>

            <span className="text-[11px] theme-secondary ml-auto">
              Command: <code className="px-1.5 py-0.5 rounded bg-black/40 font-mono text-xs">ollama run {OFFLINE_MODEL}</code>
            </span>
          </div>

          {ollamaStatus?.installedModels && ollamaStatus.installedModels.length > 0 && (
            <div className="pt-2 border-t border-theme-primary/30">
              <div className="text-xs font-medium mb-1.5">Installed Offline Models:</div>
              <div className="flex items-center gap-2 flex-wrap">
                {ollamaStatus.installedModels.map((m) => (
                  <span key={m} className="px-2 py-1 rounded-md text-xs font-mono bg-theme-accent/60 border border-theme-primary text-cyan-300">
                    {m}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
