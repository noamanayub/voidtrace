/**
 * Dataset API Routes
 *
 * GET    /v1/dataset/stats    — Dataset statistics
 * GET    /v1/dataset/export   — Export full dataset as JSON (JSONL-compatible)
 * DELETE /v1/dataset/:id      — Delete a specific entry (for GDPR-style right to delete)
 */

import { Router } from 'express'
import { getDataset, getDatasetStats, deleteEntry } from '../lib/dataset'

export const datasetRoutes = Router()

datasetRoutes.get('/stats', (_req, res) => {
  res.json(getDatasetStats())
})

datasetRoutes.get('/export', (req, res) => {
  const format = req.query.format || 'json'
  const dataset = getDataset()

  if (format === 'jsonl') {
    // JSONL format — one JSON object per line, ideal for HF Datasets
    res.setHeader('Content-Type', 'application/x-ndjson')
    res.setHeader('Content-Disposition', 'attachment; filename="voidtrace-dataset.jsonl"')
    const lines = dataset.map(entry => JSON.stringify(entry))
    res.send(lines.join('\n') + '\n')
  } else {
    // Standard JSON array
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Content-Disposition', 'attachment; filename="voidtrace-dataset.json"')
    res.json({
      metadata: {
        name: 'VoidTrace Research Dataset',
        description: 'Opt-in collection of LLM interactions with AutoTune, Disguise, and RACE pipeline metadata.',
        license: 'AGPL-3.0',
        source: process.env.HF_DATASET_REPO ? `https://huggingface.co/datasets/${process.env.HF_DATASET_REPO}` : null,
        exported_at: new Date().toISOString(),
        total_entries: dataset.length,
      },
      data: dataset,
    })
  }
})

datasetRoutes.delete('/:id', (req, res) => {
  const { id } = req.params
  const result = deleteEntry(id, req.apiKeyId ?? 'anonymous')

  if (result === 'deleted') {
    res.json({ deleted: true, id })
  } else if (result === 'forbidden') {
    res.status(403).json({ error: 'Only the API key that contributed this entry can delete it', id })
  } else {
    res.status(404).json({ error: 'Entry not found', id })
  }
})
