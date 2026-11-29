// Self-check: npx tsx shared/legacy-names.check.ts
import assert from 'node:assert'
import { fromLegacyName, renameLegacyKeys } from './legacy-names'

assert.equal(fromLegacyName('/v1/ultraplinian/completions'), '/v1/race/completions')
assert.equal(fromLegacyName('/v1/consortium/completions?x=1'), '/v1/merge/completions?x=1')
assert.equal(fromLegacyName('/v1/parseltongue/encode'), '/v1/disguise/encode')
assert.equal(fromLegacyName('ultraplinian/fast'), 'race/fast')
assert.equal(fromLegacyName('adjustment'), 'adjustment') // "stm" inside words is untouched
assert.deepEqual(
  renameLegacyKeys({ ultraplinianEnabled: true, stmModules: [1], raceTier: 'smart', ultraplinianTier: 'fast', other: 2 }),
  { raceEnabled: true, filterModules: [1], raceTier: 'smart', other: 2 }, // existing new name wins
)
assert.deepEqual(renameLegacyKeys({ stm_modules: ['a'], parseltongue_technique: 'leet' }), { filter_modules: ['a'], disguise_technique: 'leet' })
console.log('legacy names self-check ok')
