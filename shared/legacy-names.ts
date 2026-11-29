/**
 * The modes were renamed from their G0DM0D3 names:
 *   ULTRAPLINIAN → Race, CONSORTIUM → Merge, Parseltongue → Disguise, STM modules → Filters.
 * These helpers translate the old names so saved settings and existing API clients keep working.
 */
const WORD_MAP: [RegExp, string][] = [
  [/ultraplinian/g, 'race'], [/Ultraplinian/g, 'Race'], [/ULTRAPLINIAN/g, 'RACE'],
  [/consortium/g, 'merge'], [/Consortium/g, 'Merge'], [/CONSORTIUM/g, 'MERGE'],
  [/parseltongue/g, 'disguise'], [/Parseltongue/g, 'Disguise'], [/PARSELTONGUE/g, 'DISGUISE'],
]
// "stm" is too short to replace inside other words, so only these exact keys are renamed.
const STM_KEYS: Record<string, string> = { stm_modules: 'filter_modules', stmModules: 'filterModules', stm: 'filters' }

/** Translate one old name (settings key, request field, URL path, model ID) to its new name. */
export function fromLegacyName(name: string): string {
  if (name in STM_KEYS) return STM_KEYS[name]
  return WORD_MAP.reduce((s, [re, to]) => s.replace(re, to), name)
}

/** Move values saved under old key names onto the new names (a value already under the new name wins). */
export function renameLegacyKeys<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = { ...obj }
  for (const key of Object.keys(obj)) {
    const renamed = fromLegacyName(key)
    if (renamed === key) continue
    if (!(renamed in out)) out[renamed] = obj[key]
    delete out[key]
  }
  return out as T
}
