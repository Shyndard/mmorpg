import presets from '../config/graphics.json' with { type: 'json' }
import limits from '../config/graphics-custom.json' with { type: 'json' }

export { presets }
export const storageKey = 'frostvale-graphics'
const numbers = ['ratio', 'far', 'flakes', 'lights', 'treeDetail', 'treeSilhouette']

const snap = (value, { min, max, step }) => {
  const clamped = Math.min(max, Math.max(min, value))
  const stepped = Math.round(clamped / step) * step
  return Math.min(max, Math.max(min, Number(stepped.toFixed(4))))
}

const flag = (value, fallback) => (value === true || value === false ? value : !!fallback)

export function presetIndex(requested) {
  return presets.findIndex(
    (profile, i) => requested === String(i) || requested === profile.name.toLowerCase(),
  )
}

export function presetProfile(index) {
  return { ...presets[index] }
}

export function clampProfile(input = {}, fallback = presets[1]) {
  const source = input && typeof input === 'object' ? input : {}
  const profile = {
    name: 'Personnalisé',
    shadows: flag(source.shadows, fallback.shadows),
    antialias: flag(source.antialias, fallback.antialias),
  }
  for (const key of numbers) {
    const value = Number(source[key])
    profile[key] = snap(Number.isFinite(value) ? value : fallback[key], limits[key])
  }
  if (profile.treeSilhouette < profile.treeDetail) profile.treeSilhouette = profile.treeDetail
  return profile
}

export function profileKey(profile) {
  return [
    profile.ratio,
    profile.far,
    profile.flakes,
    profile.shadows ? 1 : 0,
    profile.lights,
    profile.treeDetail,
    profile.treeSilhouette,
  ].join(':')
}

export function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (!saved || typeof saved !== 'object') return null
    const preset = Number.isInteger(saved.preset) && presets[saved.preset] ? saved.preset : null
    const custom = saved.custom ? clampProfile(saved.custom) : null
    if (saved.mode === 'custom' && custom) return { mode: 'custom', preset, custom }
    if (saved.mode === 'preset' && preset !== null) return { mode: 'preset', preset, custom }
    return null
  } catch {
    return null
  }
}

export function saveChoice(choice) {
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        mode: choice.mode,
        preset: choice.preset,
        custom: choice.custom,
      }),
    )
  } catch {}
}

export function bootAntialias(requested) {
  const index = presetIndex(requested)
  if (index >= 0) return presets[index].antialias
  const saved = readSaved()
  if (saved?.mode === 'custom') return saved.custom.antialias
  if (saved?.mode === 'preset') return presets[saved.preset].antialias
  return true
}

export function resolveStartup({ requested, software, mobile }) {
  const index = presetIndex(requested)
  const saved = readSaved()
  const fallback = presets[software || mobile ? 0 : 1]
  const custom = saved?.custom || clampProfile(index >= 0 ? presets[index] : fallback)
  if (index >= 0) return { mode: 'preset', preset: index, custom, profile: presetProfile(index) }
  if (saved?.mode === 'custom')
    return { mode: 'custom', preset: saved.preset, custom: saved.custom, profile: saved.custom }
  if (saved?.mode === 'preset')
    return { mode: 'preset', preset: saved.preset, custom, profile: presetProfile(saved.preset) }
  const preset = software || mobile ? 0 : 1
  return { mode: 'preset', preset, custom: clampProfile(presets[preset]), profile: presetProfile(preset) }
}
