'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import {
  X,
  FileDown,
  RefreshCw,
  Loader2,
  Maximize2,
  SlidersHorizontal,
  RectangleVertical,
  RectangleHorizontal,
  FileText,
  Eye,
} from 'lucide-react'
import type { Conversation } from '@/store'
import { modelLabel } from '@/lib/providers'
import { toast } from '@/lib/toast'

export interface PdfExportOptions {
  pageSize: string | { width: number; height: number }
  landscape: boolean
  margins: { top: number; right: number; bottom: number; left: number }
  scale: number
  printBackground: boolean
}

interface VoidPdfBridge {
  preview?: (opts: PdfExportOptions) => Promise<{ ok: boolean; base64?: string; bytes?: number; error?: string }>
  save: (title: string, opts?: PdfExportOptions) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>
}

type PagePresetId = 'A4' | 'Letter' | 'Legal' | 'A5' | 'A3' | 'Tabloid' | '16:9' | '4:3' | 'Custom'

interface PagePreset {
  id: PagePresetId
  label: string
  ratioLabel: string
  widthMm: number
  heightMm: number
  electronSize?: string
}

const PAGE_PRESETS: PagePreset[] = [
  { id: 'A4', label: 'A4', ratioLabel: '210 x 297 mm', widthMm: 210, heightMm: 297, electronSize: 'A4' },
  { id: 'Letter', label: 'Letter', ratioLabel: '216 x 279 mm', widthMm: 215.9, heightMm: 279.4, electronSize: 'Letter' },
  { id: 'Legal', label: 'Legal', ratioLabel: '216 x 356 mm', widthMm: 215.9, heightMm: 355.6, electronSize: 'Legal' },
  { id: 'A5', label: 'A5', ratioLabel: '148 x 210 mm', widthMm: 148, heightMm: 210, electronSize: 'A5' },
  { id: 'A3', label: 'A3', ratioLabel: '297 x 420 mm', widthMm: 297, heightMm: 420, electronSize: 'A3' },
  { id: 'Tabloid', label: 'Tabloid', ratioLabel: '279 x 432 mm', widthMm: 279.4, heightMm: 431.8, electronSize: 'Tabloid' },
  { id: '16:9', label: '16:9 Slide', ratioLabel: '297 x 167 mm', widthMm: 297, heightMm: 167 },
  { id: '4:3', label: '4:3 Page', ratioLabel: '254 x 190 mm', widthMm: 254, heightMm: 190.5 },
  { id: 'Custom', label: 'Custom', ratioLabel: 'Custom mm', widthMm: 210, heightMm: 297 },
]

const MARGIN_PRESETS = [
  { label: 'None', mm: 0 },
  { label: 'Compact', mm: 10 },
  { label: 'Normal', mm: 18 },
  { label: 'Wide', mm: 26 },
]

interface PdfExportModalProps {
  conversation: Conversation
  assistantName: string
  title: string
  onClose: () => void
}

function base64ToPdfBlobUrl(base64: string): string {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const blob = new Blob([bytes], { type: 'application/pdf' })
  return URL.createObjectURL(blob)
}

function formatPreviewTime(ts: number): string {
  const d = new Date(ts)
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

export function PdfExportModal({ conversation, assistantName, title, onClose }: PdfExportModalProps) {
  const messageCount = conversation.messages.length
  const [presetId, setPresetId] = useState<PagePresetId>('A4')
  const [customWidthMm, setCustomWidthMm] = useState(210)
  const [customHeightMm, setCustomHeightMm] = useState(297)
  const [landscape, setLandscape] = useState(false)
  const [margins, setMargins] = useState({ top: 18, right: 18, bottom: 18, left: 18 })
  const [scale, setScale] = useState(1)
  const [printBackground, setPrintBackground] = useState(true)
  const [previewMode, setPreviewMode] = useState<'native' | 'layout'>('native')

  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewBytes, setPreviewBytes] = useState<number>(0)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const prevUrlRef = useRef<string | null>(null)
  const reqIdRef = useRef(0)

  const pdfBridge: VoidPdfBridge | undefined =
    typeof window !== 'undefined' ? (window as unknown as { voidPdf?: VoidPdfBridge }).voidPdf : undefined
  const supportsLivePreview = Boolean(pdfBridge && typeof pdfBridge.preview === 'function')

  const buildOptions = useCallback((): PdfExportOptions => {
    const preset = PAGE_PRESETS.find((p) => p.id === presetId) ?? PAGE_PRESETS[0]
    let pageSize: string | { width: number; height: number }
    if (preset.electronSize) {
      pageSize = preset.electronSize
    } else if (presetId === 'Custom') {
      pageSize = {
        width: Math.max(60, customWidthMm) / 25.4,
        height: Math.max(60, customHeightMm) / 25.4,
      }
    } else {
      pageSize = {
        width: preset.widthMm / 25.4,
        height: preset.heightMm / 25.4,
      }
    }
    return {
      pageSize,
      landscape,
      margins,
      scale,
      printBackground,
    }
  }, [presetId, customWidthMm, customHeightMm, landscape, margins, scale, printBackground])

  const generatePreview = useCallback(async () => {
    if (!pdfBridge?.preview) return
    const reqId = ++reqIdRef.current
    setLoadingPreview(true)
    setPreviewError(null)
    // Keep a small inner inset while Electron applies exact millimeter margins
    document.documentElement.style.setProperty('--vt-print-pad', '6px')
    if (!printBackground) {
      document.documentElement.setAttribute('data-vt-print-light', 'true')
    } else {
      document.documentElement.removeAttribute('data-vt-print-light')
    }
    try {
      const res = await pdfBridge.preview(buildOptions())
      if (reqId !== reqIdRef.current) return
      if (res.ok && res.base64) {
        const url = base64ToPdfBlobUrl(res.base64)
        const oldUrl = prevUrlRef.current
        prevUrlRef.current = url
        setPreviewUrl(url)
        setPreviewBytes(res.bytes ?? 0)
        if (oldUrl) {
          setTimeout(() => URL.revokeObjectURL(oldUrl), 1500)
        }
      } else {
        setPreviewError(res.error || 'Could not render PDF preview')
      }
    } catch (err) {
      if (reqId !== reqIdRef.current) return
      setPreviewError(err instanceof Error ? err.message : 'PDF preview failed')
    } finally {
      document.documentElement.style.removeProperty('--vt-print-pad')
      document.documentElement.removeAttribute('data-vt-print-light')
      if (reqId === reqIdRef.current) {
        setLoadingPreview(false)
      }
    }
  }, [pdfBridge, buildOptions, printBackground])

  // Debounced live preview whenever layout options change
  useEffect(() => {
    if (!supportsLivePreview) return
    const timer = setTimeout(() => {
      generatePreview()
    }, 260)
    return () => clearTimeout(timer)
  }, [supportsLivePreview, generatePreview])

  // Close on Escape and clean up blob URL on unmount
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current)
    }
  }, [onClose])

  const handleDownload = async () => {
    setSaving(true)
    const opts = buildOptions()
    if (pdfBridge?.save) {
      document.documentElement.style.setProperty('--vt-print-pad', '6px')
      if (!printBackground) {
        document.documentElement.setAttribute('data-vt-print-light', 'true')
      } else {
        document.documentElement.removeAttribute('data-vt-print-light')
      }
      try {
        const result = await pdfBridge.save(title, opts)
        if (result.ok && result.path) {
          toast(`Saved PDF to ${result.path}`, 4000)
          onClose()
        } else if (result.error) {
          toast(`PDF export failed: ${result.error}`, 4000)
        }
      } finally {
        document.documentElement.style.removeProperty('--vt-print-pad')
        document.documentElement.removeAttribute('data-vt-print-light')
        setSaving(false)
      }
      return
    }

    // Browser fallback
    setSaving(false)
    const prevTitle = document.title
    document.title = title
    toast('Choose "Save as PDF" as the destination to download.', 4000)
    setTimeout(() => {
      window.print()
      document.title = prevTitle
    }, 50)
  }

  const activePreset = PAGE_PRESETS.find((p) => p.id === presetId) ?? PAGE_PRESETS[0]
  const rawW = presetId === 'Custom' ? customWidthMm : activePreset.widthMm
  const rawH = presetId === 'Custom' ? customHeightMm : activePreset.heightMm
  const displayW = landscape ? rawH : rawW
  const displayH = landscape ? rawW : rawH

  // True proportional sheet scaling for the live layout preview
  const maxSheetW = 540
  const maxSheetH = 560
  const pxPerMm = Math.min(maxSheetW / Math.max(60, displayW), maxSheetH / Math.max(60, displayH))
  const sheetW = Math.round(displayW * pxPerMm)
  const sheetH = Math.round(displayH * pxPerMm)
  const previewBaseFontPx = Math.max(8, Math.min(18, 10.5 * (pxPerMm / 2.2) * scale))

  const showNativePdf = supportsLivePreview && previewMode === 'native'
  const setUniformMargin = (mm: number) => setMargins({ top: mm, right: mm, bottom: mm, left: mm })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Export PDF Preview"
        className="relative w-full max-w-5xl h-[calc(100dvh-2rem)] sm:h-[calc(100dvh-3.5rem)] max-h-[840px]
          flex flex-col bg-theme-bg border border-theme-primary rounded-2xl shadow-2xl overflow-hidden apple-fade-up"
      >
        {/* Header */}
        <div className="flex-shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-theme-primary apple-surface">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileDown className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--brand)' }} />
            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-tight truncate">Export PDF</h2>
              <p className="text-xs theme-secondary truncate">
                {title} ({messageCount} messages{previewBytes > 0 ? `, ${(previewBytes / 1024).toFixed(0)} KB` : ''})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="apple-interactive p-2 rounded-lg hover:bg-theme-accent theme-secondary hover:theme-text"
            aria-label="Close PDF export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body: Split Pane */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Controls */}
          <div className="w-full md:w-80 flex-shrink-0 border-b md:border-b-0 md:border-r border-theme-primary p-5 overflow-y-auto space-y-5 bg-theme-dim/40">
            {/* Page Size / Ratio */}
            <div className="space-y-2">
              <label className="text-xs font-medium theme-secondary flex items-center gap-1.5">
                <Maximize2 className="w-3.5 h-3.5" />
                Page Size and Ratio
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {PAGE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPresetId(p.id)
                      if (p.id === '16:9' || p.id === '4:3') setLandscape(false)
                    }}
                    className={`apple-interactive px-2 py-1.5 rounded-lg text-xs font-medium border text-center ${
                      presetId === p.id
                        ? 'border-theme-brand/60 bg-theme-brand/15 theme-primary'
                        : 'border-theme-primary bg-theme-bg/60 theme-secondary hover:bg-theme-accent/60'
                    }`}
                    style={presetId === p.id ? { borderColor: 'var(--brand)', color: 'var(--brand)' } : undefined}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {presetId === 'Custom' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="text-[11px] theme-secondary space-y-1 block">
                    <span>Width (mm)</span>
                    <input
                      type="number"
                      min={60}
                      max={600}
                      value={customWidthMm}
                      onChange={(e) => setCustomWidthMm(Number(e.target.value) || 210)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-theme-bg border border-theme-primary rounded-lg focus:outline-none"
                    />
                  </label>
                  <label className="text-[11px] theme-secondary space-y-1 block">
                    <span>Height (mm)</span>
                    <input
                      type="number"
                      min={60}
                      max={900}
                      value={customHeightMm}
                      onChange={(e) => setCustomHeightMm(Number(e.target.value) || 297)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-theme-bg border border-theme-primary rounded-lg focus:outline-none"
                    />
                  </label>
                </div>
              )}
              <div className="text-[11px] font-mono theme-secondary">
                Active dimensions: {Math.round(displayW)} x {Math.round(displayH)} mm
              </div>
            </div>

            {/* Orientation */}
            <div className="space-y-2">
              <span className="text-xs font-medium theme-secondary block">Orientation</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLandscape(false)}
                  className={`apple-interactive flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border ${
                    !landscape
                      ? 'bg-theme-brand/15 theme-primary'
                      : 'border-theme-primary bg-theme-bg/60 theme-secondary hover:bg-theme-accent/60'
                  }`}
                  style={!landscape ? { borderColor: 'var(--brand)', color: 'var(--brand)' } : undefined}
                >
                  <RectangleVertical className="w-3.5 h-3.5" />
                  Portrait
                </button>
                <button
                  type="button"
                  onClick={() => setLandscape(true)}
                  className={`apple-interactive flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border ${
                    landscape
                      ? 'bg-theme-brand/15 theme-primary'
                      : 'border-theme-primary bg-theme-bg/60 theme-secondary hover:bg-theme-accent/60'
                  }`}
                  style={landscape ? { borderColor: 'var(--brand)', color: 'var(--brand)' } : undefined}
                >
                  <RectangleHorizontal className="w-3.5 h-3.5" />
                  Landscape
                </button>
              </div>
            </div>

            {/* Margins */}
            <div className="space-y-2.5">
              <span className="text-xs font-medium theme-secondary block">Margins (mm)</span>
              <div className="grid grid-cols-4 gap-1.5">
                {MARGIN_PRESETS.map((mp) => {
                  const active =
                    margins.top === mp.mm &&
                    margins.right === mp.mm &&
                    margins.bottom === mp.mm &&
                    margins.left === mp.mm
                  return (
                    <button
                      key={mp.label}
                      type="button"
                      onClick={() => setUniformMargin(mp.mm)}
                      className={`apple-interactive px-2 py-1.5 rounded-lg text-[11px] font-medium border ${
                        active
                          ? 'bg-theme-brand/15'
                          : 'border-theme-primary bg-theme-bg/60 theme-secondary hover:bg-theme-accent/60'
                      }`}
                      style={active ? { borderColor: 'var(--brand)', color: 'var(--brand)' } : undefined}
                    >
                      {mp.label}
                    </button>
                  )
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
                  <label key={side} className="text-[11px] theme-secondary space-y-1 block">
                    <span className="capitalize">{side}</span>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={margins[side]}
                      onChange={(e) =>
                        setMargins((prev) => ({
                          ...prev,
                          [side]: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-theme-bg border border-theme-primary rounded-lg focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Scale */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium theme-secondary flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Content Scale
                </span>
                <span className="font-mono tabular-nums theme-primary">{Math.round(scale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.3}
                step={0.05}
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                className="w-full accent-[var(--brand)]"
              />
            </div>

            {/* Background graphics */}
            <label className="flex items-center justify-between gap-2 text-xs cursor-pointer select-none pt-1">
              <span className="theme-secondary">Include theme background colors</span>
              <input
                type="checkbox"
                checked={printBackground}
                onChange={(e) => setPrintBackground(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--brand)]"
              />
            </label>
          </div>

          {/* Right Live Preview Pane */}
          <div className="flex-1 min-w-0 bg-black/40 relative flex flex-col">
            {/* Preview Mode Bar */}
            <div className="flex-shrink-0 flex items-center justify-between px-4 py-2 border-b border-theme-primary/60 bg-theme-dim/50 text-[11px]">
              <div className="flex items-center gap-2 theme-secondary font-mono">
                <FileText className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />
                <span>
                  {activePreset.label} ({Math.round(displayW)} x {Math.round(displayH)} mm, {landscape ? 'Landscape' : 'Portrait'})
                </span>
              </div>
              {supportsLivePreview && (
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-theme-bg/70 border border-theme-primary">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('native')}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                      previewMode === 'native' ? 'bg-theme-accent theme-text' : 'theme-secondary hover:theme-text'
                    }`}
                  >
                    Native PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('layout')}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                      previewMode === 'layout' ? 'bg-theme-accent theme-text' : 'theme-secondary hover:theme-text'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    Page Layout
                  </button>
                </div>
              )}
            </div>

            {showNativePdf ? (
              <div className="flex-1 relative min-h-0 flex flex-col">
                {loadingPreview && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/45 backdrop-blur-xs">
                    <div className="flex items-center gap-2 px-4 py-2 rounded-xl apple-surface text-xs theme-text">
                      <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--brand)' }} />
                      Rendering PDF preview...
                    </div>
                  </div>
                )}
                {previewError ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
                    <p className="text-sm text-red-400">{previewError}</p>
                    <button
                      type="button"
                      onClick={generatePreview}
                      className="apple-interactive inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-theme-primary bg-theme-dim hover:bg-theme-accent"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry Preview
                    </button>
                  </div>
                ) : previewUrl ? (
                  <iframe
                    key={previewUrl}
                    src={`${previewUrl}#toolbar=1&navpanes=0&view=Fit`}
                    title="PDF Preview"
                    className="w-full h-full border-0 bg-neutral-900"
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs theme-secondary">
                    Preparing PDF preview...
                  </div>
                )}
              </div>
            ) : (
              /* Live interactive page preview showing real conversation text, margins, ratio, and scale */
              <div className="flex-1 flex flex-col items-center justify-start p-5 overflow-auto">
                <div
                  className="border border-theme-primary/70 rounded-md shadow-2xl transition-all duration-200 flex flex-col flex-shrink-0 overflow-hidden"
                  style={{
                    width: `${sheetW}px`,
                    minHeight: `${sheetH}px`,
                    background: printBackground ? 'var(--bg)' : '#ffffff',
                    color: printBackground ? 'var(--text)' : '#111827',
                    paddingTop: `${Math.round(margins.top * pxPerMm)}px`,
                    paddingRight: `${Math.round(margins.right * pxPerMm)}px`,
                    paddingBottom: `${Math.round(margins.bottom * pxPerMm)}px`,
                    paddingLeft: `${Math.round(margins.left * pxPerMm)}px`,
                  }}
                >
                  <div
                    className="flex-1 border border-dashed rounded-sm p-4 flex flex-col gap-3 overflow-hidden"
                    style={{
                      borderColor: printBackground ? 'rgba(255,255,255,0.16)' : 'rgba(17,24,39,0.2)',
                      fontSize: `${previewBaseFontPx}px`,
                      lineHeight: 1.5,
                    }}
                  >
                    {/* Cover Header */}
                    <div className="pb-2 border-b" style={{ borderColor: printBackground ? 'rgba(255,255,255,0.1)' : 'rgba(17,24,39,0.12)' }}>
                      <div
                        className="font-bold uppercase tracking-widest mb-1"
                        style={{ color: 'var(--brand)', fontSize: '0.72em' }}
                      >
                        VoidTrace Intelligent
                      </div>
                      <div className="font-semibold leading-snug" style={{ fontSize: '1.5em' }}>
                        {conversation.title || 'Conversation'}
                      </div>
                      <div
                        className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5"
                        style={{
                          fontSize: '0.78em',
                          color: printBackground ? 'var(--secondary)' : '#4b5563',
                        }}
                      >
                        <span>Model: {modelLabel(conversation.model)}</span>
                        <span>Messages: {messageCount}</span>
                      </div>
                    </div>

                    {/* Actual Conversation Messages */}
                    <div className="space-y-2 flex-1">
                      {conversation.messages.map((m) => {
                        const isUser = m.role === 'user'
                        const turnBg = printBackground
                          ? isUser
                            ? 'var(--user-bubble)'
                            : 'var(--dim)'
                          : isUser
                            ? '#ecfdf5'
                            : '#f3f4f6'
                        const turnText = printBackground
                          ? isUser
                            ? 'var(--user-bubble-text)'
                            : 'var(--text)'
                          : '#111827'
                        const roleColor = isUser
                          ? printBackground
                            ? 'var(--user-bubble-text)'
                            : '#047857'
                          : printBackground
                            ? 'var(--brand)'
                            : '#059669'

                        return (
                          <div
                            key={m.id}
                            className="rounded-xl px-3.5 py-2.5 break-words"
                            style={{ background: turnBg, color: turnText }}
                          >
                            <div className="flex items-baseline justify-between gap-2 mb-1">
                              <span className="font-bold" style={{ color: roleColor, fontSize: '0.88em' }}>
                                {isUser ? 'You' : assistantName}
                              </span>
                              <span
                                className="tabular-nums opacity-75 truncate"
                                style={{ fontSize: '0.72em' }}
                              >
                                {formatPreviewTime(m.timestamp)}
                                {!isUser && m.model ? ` (${modelLabel(m.model)})` : ''}
                              </span>
                            </div>
                            <div className="prose prose-sm max-w-none [&_p]:my-1 [&_pre]:p-2 [&_pre]:rounded [&_pre]:overflow-x-auto [&_pre]:bg-black/25 [&_code]:font-mono [&_code]:text-[0.88em] [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4">
                              <ReactMarkdown>{m.content}</ReactMarkdown>
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    {/* Footer */}
                    <div
                      className="pt-2 mt-auto text-center border-t"
                      style={{
                        borderColor: printBackground ? 'rgba(255,255,255,0.08)' : 'rgba(17,24,39,0.1)',
                        color: printBackground ? 'var(--secondary)' : '#6b7280',
                        fontSize: '0.72em',
                      }}
                    >
                      Generated by VoidTrace Intelligent
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex-shrink-0 flex items-center justify-between gap-3 px-5 py-3.5 border-t border-theme-primary apple-surface">
          <button
            type="button"
            onClick={generatePreview}
            disabled={!supportsLivePreview || loadingPreview}
            className="apple-interactive inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium
              bg-theme-dim border border-theme-primary hover:bg-theme-accent disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingPreview ? 'animate-spin' : ''}`} />
            Refresh Preview
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="apple-interactive px-4 py-2 rounded-xl text-xs font-medium theme-secondary hover:bg-theme-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={saving}
              className="hacker-btn apple-interactive inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold hover:opacity-95 disabled:opacity-50"
              style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
              {saving ? 'Saving PDF...' : 'Download PDF'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
