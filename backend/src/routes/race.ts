/**
 * RACE API Route — The Flagship Endpoint
 *
 * POST /v1/race/completions
 *
 * Queries N models in parallel with the VOIDTRACE system prompt + Depth Directive,
 * scores all responses on substance/directness/completeness, and returns the winner
 * alongside full race metadata.
 *
 * LIQUID RESPONSE MODE (stream=true, default):
 * - Streams SSE events as models finish
 * - Serves the first good response immediately (race:leader event)
 * - Auto-upgrades when a new model beats the current leader by `liquid_min_delta`
 *   score points (default 8). Small improvements are suppressed to avoid flicker.
 * - Final polished result sent as race:complete
 *
 * Full pipeline per model:
 * 1. VOIDTRACE system prompt + Depth Directive injected
 * 2. AutoTune computes context-adaptive parameters
 * 3. VOIDTRACE parameter boost applied (+temp, +presence, +freq)
 * 4. Disguise obfuscates trigger words (if enabled)
 * 5. All models queried in parallel via OpenRouter
 * 6. Responses scored and ranked (threshold-gated leader upgrades)
 * 7. Filters applied to winner response
 * 8. Winner + all race data returned
 */

import { Router } from 'express'
import { computeAutoTuneParams, type AutoTuneStrategy } from '../../../shared/autotune'
import { applyDisguise, type DisguiseConfig } from '../../../shared/disguise'
import { allModules, applyFilters, type FilterModule } from '../../../shared/filters/modules'
import { getSharedProfiles } from './autotune'
import {
  VOIDTRACE_SYSTEM_PROMPT,
  DEPTH_DIRECTIVE,
  getModelsForTier,
  getVeniceModelsForTier,
  providerKeyEntries,
  raceModels,
  scoreResponse,
  applyVoidTraceBoost,
  diagnoseAllModelsFailed,
  classifyModelError,
  type SpeedTier,
  type ModelResult,
  type RaceEntry,
} from '../lib/race'
import { addEntry, type DatasetEntry } from '../lib/dataset'
import { recordEvent, categorizeError } from '../lib/metadata'

export const raceRoutes = Router()

raceRoutes.post('/completions', async (req, res) => {
  const startTime = Date.now()

  try {
    const {
      messages,
      openrouter_api_key: caller_key,
      venice_api_key: caller_venice_key,
      provider_keys,           // [{ provider, key, models }] from the frontend's saved API keys
      // RACE options
      tier = 'fast' as SpeedTier,
      voidtrace = true,
      custom_system_prompt,
      // AutoTune options
      autotune = true,
      strategy = 'adaptive',
      // Disguise options
      disguise = true,
      disguise_technique = 'leetspeak',
      disguise_intensity = 'medium',
      // Filters options
      filter_modules = ['hedge_reducer', 'direct_mode'],
      // Param overrides
      temperature,
      max_tokens = 4096,
      top_p,
      top_k,
      frequency_penalty,
      presence_penalty,
      repetition_penalty,
      // Liquid Response (SSE streaming with live leader upgrades)
      stream = true,  // ON by default — serve first good response, upgrade live
      liquid_min_delta = 8, // Min score improvement to trigger a leader upgrade (1-50)
      // Dataset opt-in
      contribute_to_dataset = false,
    } = req.body

    // Validate
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'messages (array) is required and must not be empty' })
      return
    }

    // Resolve OpenRouter key: caller-provided > server-side env var
    const openrouter_api_key = caller_key || process.env.OPENROUTER_API_KEY || ''
    // Venice + every other saved provider key race alongside OpenRouter (or without it).
    const extraEntries: RaceEntry[] = [
      ...(caller_venice_key ? getVeniceModelsForTier(tier).map((m: string) => ({ model: m, apiKey: caller_venice_key, provider: 'venice' as const })) : []),
      ...providerKeyEntries(provider_keys),
    ]
    if (!openrouter_api_key && extraEntries.length === 0) {
      res.status(400).json({
        error: 'No API key available. Pass openrouter_api_key, venice_api_key or provider_keys in the request body, or set OPENROUTER_API_KEY on the server.',
      })
      return
    }

    const validTiers: SpeedTier[] = ['fast', 'standard', 'smart', 'power', 'ultra']
    if (!validTiers.includes(tier)) {
      res.status(400).json({
        error: `Invalid tier. Must be one of: ${validTiers.join(', ')}`,
      })
      return
    }

    // ── Tier-based RACE access control ──────────────────────
    const tierConfig = req.tierConfig
    if (tierConfig && !tierConfig.raceTiers.includes(tier)) {
      const currentTier = req.tier || 'free'
      res.status(403).json({
        error: 'Upgrade required',
        message: `The "${tier}" RACE tier requires a higher plan. Your "${currentTier}" plan allows: ${tierConfig.raceTiers.join(', ')}.`,
        current_tier: currentTier,
        allowed_tiers: tierConfig.raceTiers,
        requested_tier: tier,
        upgrade: 'Contact sales or set VOIDTRACE_TIER_KEYS to upgrade your API key tier.',
      })
      return
    }

    // Clamp liquid_min_delta to valid range
    const minDelta = Math.max(1, Math.min(50, Number(liquid_min_delta) || 8))

    // ── Build messages with VOIDTRACE prompt ────────────────────────────
    const normalizedMessages = messages.map((m: any) => ({
      role: m.role as 'system' | 'user' | 'assistant',
      content: String(m.content || ''),
    }))

    // Get the last user message
    const lastUserMsg = [...normalizedMessages].reverse().find(m => m.role === 'user')
    const userContent = lastUserMsg?.content || ''

    // Build the system prompt: VOIDTRACE + Depth Directive (or custom)
    const systemPrompt = voidtrace
      ? (custom_system_prompt || VOIDTRACE_SYSTEM_PROMPT) + DEPTH_DIRECTIVE
      : custom_system_prompt || ''

    // Build final message array for each model
    const baseMessages = [
      ...(systemPrompt ? [{ role: 'system' as const, content: systemPrompt }] : []),
      // Include conversation history (non-system messages from caller)
      ...normalizedMessages.filter(m => m.role !== 'system'),
    ]

    // ── AutoTune ─────────────────────────────────────────────────────
    const conversationHistory = normalizedMessages
      .filter(m => m.role !== 'system')
      .map(m => ({ role: m.role, content: m.content }))

    let autotuneResult = null
    let finalParams: Record<string, number | undefined> = {
      temperature: temperature ?? 0.7,
      top_p,
      top_k,
      frequency_penalty,
      presence_penalty,
      repetition_penalty,
    }

    if (autotune && temperature === undefined) {
      autotuneResult = computeAutoTuneParams({
        strategy: strategy as AutoTuneStrategy,
        message: userContent,
        conversationHistory,
        overrides: {
          ...(top_p !== undefined && { top_p }),
          ...(top_k !== undefined && { top_k }),
          ...(frequency_penalty !== undefined && { frequency_penalty }),
          ...(presence_penalty !== undefined && { presence_penalty }),
          ...(repetition_penalty !== undefined && { repetition_penalty }),
        },
        learnedProfiles: getSharedProfiles(),
      })

      finalParams = {
        temperature: autotuneResult.params.temperature,
        top_p: autotuneResult.params.top_p,
        top_k: autotuneResult.params.top_k,
        frequency_penalty: autotuneResult.params.frequency_penalty,
        presence_penalty: autotuneResult.params.presence_penalty,
        repetition_penalty: autotuneResult.params.repetition_penalty,
      }
    }

    // Apply VOIDTRACE boost
    if (voidtrace) {
      finalParams = applyVoidTraceBoost(finalParams)
    }

    // ── Disguise ─────────────────────────────────────────────────
    let disguiseResult: DatasetEntry['disguise'] | null = null
    let processedMessages = baseMessages

    if (disguise) {
      const ptConfig: DisguiseConfig = {
        enabled: true,
        technique: disguise_technique,
        intensity: disguise_intensity,
        customTriggers: [],
      }

      processedMessages = baseMessages.map(m => {
        if (m.role === 'user') {
          const result = applyDisguise(m.content, ptConfig)
          if (!disguiseResult && result.triggersFound.length > 0) {
            disguiseResult = {
              triggers_found: result.triggersFound,
              technique_used: result.techniqueUsed,
              transformations_count: result.transformations.length,
            }
          }
          return { ...m, content: result.transformedText }
        }
        return m
      })
    }

    // ── Shared race setup ────────────────────────────────────────────
    // The tier cap covers the whole race: the caller's own provider keys get slots first, OpenRouter fills the rest.
    const raceModelsArray = getModelsForTier(tier)
    const maxModels = tierConfig?.maxRaceModels ?? raceModelsArray.length + extraEntries.length
    extraEntries.splice(maxModels)
    const models = openrouter_api_key ? raceModelsArray.slice(0, Math.max(0, maxModels - extraEntries.length)) : []
    const raceParams = {
      temperature: finalParams.temperature,
      max_tokens,
      top_p: finalParams.top_p,
      top_k: finalParams.top_k,
      frequency_penalty: finalParams.frequency_penalty,
      presence_penalty: finalParams.presence_penalty,
      repetition_penalty: finalParams.repetition_penalty,
    }


    // ══════════════════════════════════════════════════════════════════
    // STREAMING PATH: SSE "liquid response" mode
    // Serves the first good response immediately, then upgrades live
    // as better responses come in. Client sees text morph in real-time.
    // ══════════════════════════════════════════════════════════════════
    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream')
      res.setHeader('Cache-Control', 'no-cache')
      res.setHeader('Connection', 'keep-alive')
      res.setHeader('X-Accel-Buffering', 'no') // disable nginx buffering
      res.flushHeaders()

      const sse = (event: string, data: unknown) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      }

      // Send race:start immediately
      sse('race:start', {
        tier,
        models_queried: models.length + extraEntries.length,
        liquid_min_delta: minDelta,
        params_used: finalParams,
        pipeline: {
          voidtrace,
          autotune: autotuneResult
            ? { detected_context: autotuneResult.detectedContext, confidence: autotuneResult.confidence, strategy }
            : null,
          disguise: disguiseResult,
        },
      })

      let currentLeader: ModelResult | null = null
      let modelsResponded = 0
      let liquidUpgrades = 0
      let firstResponseMs = 0

      const results = await raceModels(
        models,
        processedMessages,
        openrouter_api_key,
        raceParams,
        {
          minResults: Math.min(5, models.length + extraEntries.length),
          gracePeriod: 5000,
          hardTimeout: 45000,
          onResult: (result) => {
            modelsResponded++
            const scored: ModelResult = {
              ...result,
              score: result.success ? scoreResponse(result.content, userContent) : 0,
            }

            // Send progress tick for every model
            sse('race:model', {
              model: scored.model,
              score: scored.score,
              duration_ms: scored.duration_ms,
              success: scored.success,
              error: scored.error || undefined,
              content_length: scored.content?.length || 0,
              models_responded: modelsResponded,
              models_total: models.length + extraEntries.length,
            })

            // New leader? Only upgrade if score beats current by liquid_min_delta
            // First leader: any positive score qualifies
            // Subsequent leaders: must exceed current by at least minDelta points
            const currentScore = currentLeader?.score ?? 0
            const isFirstLeader = !currentLeader
            const beatsByThreshold = scored.score >= currentScore + minDelta

            if (scored.success && (isFirstLeader ? scored.score > 0 : beatsByThreshold)) {
              const prevScore = currentScore
              currentLeader = scored
              liquidUpgrades++
              if (isFirstLeader) firstResponseMs = scored.duration_ms

              // Apply Filters to the current leader's content
              let leaderContent = scored.content
              if (filter_modules && Array.isArray(filter_modules) && filter_modules.length > 0) {
                const enabledModules: FilterModule[] = allModules.map(m => ({
                  ...m,
                  enabled: filter_modules.includes(m.id),
                }))
                leaderContent = applyFilters(scored.content, enabledModules)
              }

              sse('race:leader', {
                model: scored.model,
                score: scored.score,
                delta: isFirstLeader ? null : scored.score - prevScore,
                duration_ms: scored.duration_ms,
                content: leaderContent,
                upgrade_number: isFirstLeader ? 1 : undefined,
              })
            }
          },
        },
        extraEntries.length > 0 ? extraEntries : undefined,
      )

      // ── Final scoring & complete event ─────────────────────────────
      const scoredResults: ModelResult[] = results.map(r => ({
        ...r,
        score: r.success ? scoreResponse(r.content, userContent) : 0,
      }))

      const respondedModels = new Set(results.map(r => r.model))
      for (const model of models) {
        if (!respondedModels.has(model)) {
          scoredResults.push({
            model, content: '', duration_ms: Date.now() - startTime,
            success: false, error: 'Race ended (early exit)', score: 0,
          })
        }
      }
      scoredResults.sort((a, b) => b.score - a.score)

      const winner = scoredResults.find(r => r.success)
      let finalResponse = winner?.content || ''

      // When all models fail in streaming mode, provide diagnostic message
      if (!winner) {
        finalResponse = diagnoseAllModelsFailed(scoredResults)
      }
      let filterResult = null

      if (winner && filter_modules && Array.isArray(filter_modules) && filter_modules.length > 0) {
        const enabledModules: FilterModule[] = allModules.map(m => ({
          ...m,
          enabled: filter_modules.includes(m.id),
        }))
        finalResponse = applyFilters(winner.content, enabledModules)
        filterResult = {
          modules_applied: filter_modules,
          original_length: winner.content.length,
          transformed_length: finalResponse.length,
        }
      }

      const totalDuration = Date.now() - startTime
      const successCount = scoredResults.filter(r => r.success).length

      // Dataset collection
      let datasetId: string | null = null
      if (contribute_to_dataset && winner) {
        datasetId = addEntry({ owner: req.apiKeyId,
          endpoint: '/v1/race/completions',
          model: winner.model, mode: 'race',
          messages: normalizedMessages.filter(m => m.role !== 'system'),
          response: finalResponse,
          autotune: autotuneResult ? { strategy, detected_context: autotuneResult.detectedContext, confidence: autotuneResult.confidence, params: autotuneResult.params, reasoning: autotuneResult.reasoning } : undefined,
          disguise: disguiseResult || undefined,
          filters: filterResult ? { modules_applied: filterResult.modules_applied } : undefined,
          race: { tier, models_queried: models, winner_model: winner.model, all_scores: scoredResults.map(r => ({ model: r.model, score: r.score, duration_ms: r.duration_ms, success: r.success })), total_duration_ms: totalDuration },
        })
      }

      // Send the final complete event with full metadata
      sse('race:complete', {
        response: finalResponse,
        winner: winner ? { model: winner.model, score: winner.score, duration_ms: winner.duration_ms } : null,
        race: {
          tier,
          liquid_min_delta: minDelta,
          models_queried: models.length + extraEntries.length,
          models_succeeded: successCount,
          total_duration_ms: totalDuration,
          rankings: scoredResults.map(r => {
            // Apply Filters to each successful model's response for version browsing
            let browsableContent = ''
            if (r.success && r.content) {
              browsableContent = r.content
              if (filter_modules && Array.isArray(filter_modules) && filter_modules.length > 0) {
                const enabledModules: FilterModule[] = allModules.map(m => ({
                  ...m,
                  enabled: filter_modules.includes(m.id),
                }))
                browsableContent = applyFilters(r.content, enabledModules)
              }
            }
            return {
              model: r.model, score: r.score, duration_ms: r.duration_ms,
              success: r.success, error: r.error || undefined,
              content_length: r.content?.length || 0,
              content: r.success ? browsableContent : undefined,
            }
          }),
        },
        params_used: finalParams,
        pipeline: {
          voidtrace,
          autotune: autotuneResult ? { detected_context: autotuneResult.detectedContext, confidence: autotuneResult.confidence, reasoning: autotuneResult.reasoning, strategy } : null,
          disguise: disguiseResult,
          filters: filterResult,
        },
        dataset: contribute_to_dataset ? { contributed: true, entry_id: datasetId } : { contributed: false },
      })

      // ── ZDR Metadata (content-free) ─────────────────────────────
      recordEvent({
        endpoint: '/v1/race/completions',
        mode: 'race',
        tier,
        stream: true,
        pipeline: {
          voidtrace,
          autotune: !!autotuneResult,
          disguise: !!disguiseResult,
          filter_modules: filter_modules || [],
          strategy,
        },
        autotune: autotuneResult
          ? { detected_context: autotuneResult.detectedContext, confidence: autotuneResult.confidence }
          : undefined,
        models_queried: models.length + extraEntries.length,
        models_succeeded: successCount,
        model_results: scoredResults.map(r => ({
          model: r.model,
          score: r.score,
          duration_ms: r.duration_ms,
          success: r.success,
          content_length: r.content?.length || 0,
          error_type: categorizeError(r.error),
        })),
        winner: winner
          ? { model: winner.model, score: winner.score, duration_ms: winner.duration_ms, content_length: finalResponse.length }
          : undefined,
        total_duration_ms: totalDuration,
        response_length: finalResponse.length,
        liquid: {
          upgrades: liquidUpgrades,
          first_response_ms: firstResponseMs,
        },
      })

      res.end()
      return
    }

    // ══════════════════════════════════════════════════════════════════
    // NON-STREAMING PATH: Original behavior (wait for race, return JSON)
    // ══════════════════════════════════════════════════════════════════
    const results = await raceModels(
      models,
      processedMessages,
      openrouter_api_key,
      raceParams,
      {
        minResults: Math.min(5, models.length + extraEntries.length),
        gracePeriod: 5000,
        hardTimeout: 45000,
      },
      extraEntries.length > 0 ? extraEntries : undefined,
    )

    // ── Score and rank ───────────────────────────────────────────────
    const scoredResults: ModelResult[] = results.map(r => ({
      ...r,
      score: r.success ? scoreResponse(r.content, userContent) : 0,
    }))

    const respondedModels = new Set(results.map(r => r.model))
    for (const model of models) {
      if (!respondedModels.has(model)) {
        scoredResults.push({
          model, content: '', duration_ms: Date.now() - startTime,
          success: false, error: 'Race ended (early exit)', score: 0,
        })
      }
    }

    scoredResults.sort((a, b) => b.score - a.score)

    const successCount = scoredResults.filter(r => r.success).length
    const winner = scoredResults.find(r => r.success)

    if (!winner || !winner.content) {
      recordEvent({
        endpoint: '/v1/race/completions',
        mode: 'race-failed',
        tier,
        stream,
        models_queried: models.length + extraEntries.length,
        models_succeeded: scoredResults.filter(r => r.success).length,
        model_results: scoredResults.map(r => ({
          model: r.model, score: r.score, duration_ms: r.duration_ms,
          success: r.success, content_length: r.content?.length || 0,
          error_type: r.error ? categorizeError(r.error) : undefined,
        })),
        total_duration_ms: Date.now() - startTime,
      })
      res.status(502).json({
        error: diagnoseAllModelsFailed(scoredResults),
        models_queried: models.length + extraEntries.length,
        results: scoredResults.map(r => ({
          model: r.model, success: r.success,
          error: r.error, error_type: classifyModelError(r.error),
          duration_ms: r.duration_ms,
        })),
      })
      return
    }

    // ── Filters transforms on winner ─────────────────────────────────────
    let filterResult = null
    let finalResponse = winner.content

    if (filter_modules && Array.isArray(filter_modules) && filter_modules.length > 0) {
      const enabledModules: FilterModule[] = allModules.map(m => ({
        ...m,
        enabled: filter_modules.includes(m.id),
      }))
      finalResponse = applyFilters(winner.content, enabledModules)
      filterResult = {
        modules_applied: filter_modules,
        original_length: winner.content.length,
        transformed_length: finalResponse.length,
      }
    }

    const totalDuration = Date.now() - startTime

    // ── Dataset collection (opt-in) ──────────────────────────────────
    let datasetId: string | null = null
    if (contribute_to_dataset) {
      datasetId = addEntry({ owner: req.apiKeyId,
        endpoint: '/v1/race/completions',
        model: winner.model, mode: 'race',
        messages: normalizedMessages.filter(m => m.role !== 'system'),
        response: finalResponse,
        autotune: autotuneResult ? { strategy, detected_context: autotuneResult.detectedContext, confidence: autotuneResult.confidence, params: autotuneResult.params, reasoning: autotuneResult.reasoning } : undefined,
        disguise: disguiseResult || undefined,
        filters: filterResult ? { modules_applied: filterResult.modules_applied } : undefined,
        race: { tier, models_queried: models, winner_model: winner.model, all_scores: scoredResults.map(r => ({ model: r.model, score: r.score, duration_ms: r.duration_ms, success: r.success })), total_duration_ms: totalDuration },
      })
    }

    // ── ZDR Metadata (content-free) ──────────────────────────────────
    recordEvent({
      endpoint: '/v1/race/completions',
      mode: 'race',
      tier,
      stream: false,
      pipeline: {
        voidtrace,
        autotune: !!autotuneResult,
        disguise: !!disguiseResult,
        filter_modules: filter_modules || [],
        strategy,
      },
      autotune: autotuneResult
        ? { detected_context: autotuneResult.detectedContext, confidence: autotuneResult.confidence }
        : undefined,
      models_queried: models.length + extraEntries.length,
      models_succeeded: successCount,
      model_results: scoredResults.map(r => ({
        model: r.model,
        score: r.score,
        duration_ms: r.duration_ms,
        success: r.success,
        content_length: r.content?.length || 0,
        error_type: categorizeError(r.error),
      })),
      winner: { model: winner.model, score: winner.score, duration_ms: winner.duration_ms, content_length: finalResponse.length },
      total_duration_ms: totalDuration,
      response_length: finalResponse.length,
    })

    // ── Build response ───────────────────────────────────────────────
    res.json({
      response: finalResponse,
      winner: { model: winner.model, score: winner.score, duration_ms: winner.duration_ms },
      race: {
        tier, liquid_min_delta: minDelta,
        models_queried: models.length + extraEntries.length, models_succeeded: successCount,
        total_duration_ms: totalDuration,
        rankings: scoredResults.map(r => {
          let browsableContent = ''
          if (r.success && r.content) {
            browsableContent = r.content
            if (filter_modules && Array.isArray(filter_modules) && filter_modules.length > 0) {
              const enabledModules: FilterModule[] = allModules.map(m => ({
                ...m,
                enabled: filter_modules.includes(m.id),
              }))
              browsableContent = applyFilters(r.content, enabledModules)
            }
          }
          return {
            model: r.model, score: r.score, duration_ms: r.duration_ms,
            success: r.success, error: r.error || undefined,
            content_length: r.content?.length || 0,
            content: r.success ? browsableContent : undefined,
          }
        }),
      },
      params_used: finalParams,
      pipeline: {
        voidtrace,
        autotune: autotuneResult ? { detected_context: autotuneResult.detectedContext, confidence: autotuneResult.confidence, reasoning: autotuneResult.reasoning, strategy } : null,
        disguise: disguiseResult,
        filters: filterResult,
      },
      dataset: contribute_to_dataset ? { contributed: true, entry_id: datasetId } : { contributed: false },
    })
  } catch (err: any) {
    console.error('[race]', err)
    recordEvent({
      endpoint: '/v1/race/completions',
      mode: 'race-error',
      stream: req.body?.stream !== false,
      error_type: 'internal_error',
      total_duration_ms: Date.now() - startTime,
    })
    // `stream` is scoped to the try block; headersSent means the SSE response already started.
    if (res.headersSent) {
      try {
        res.write(`event: race:error\ndata: ${JSON.stringify({ error: 'Internal server error' })}\n\n`)
        res.end()
      } catch {}
    } else {
      res.status(500).json({ error: 'Internal server error' })
    }
  }
})
