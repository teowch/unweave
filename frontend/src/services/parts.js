import { sortStems, stemInfo } from './listening.js'

// These names match the output contracts in backend/modules.py. Keep unknown
// files selectable even when a new model supplies no display metadata.
function sourceName(file) {
  if (file.includes('_htdemucs_6s.')) return '6-part split'
  if (file.includes('_htdemucs.')) return '4-part split'
  if (file.startsWith('base_')) return 'Vocal split'
  if (/^(male|female)_secondary\./.test(file)) return 'Alternate'
  if (/^(male|female)_vocals\./.test(file)) return 'Standard'
  return file
}

export function versionInfo({ id, source }, isNew = false) {
  const recommended = id.startsWith('base_vocal')
  const name = recommended ? 'Vocals and instrumental' : source
  const badge = [recommended && 'Recommended', isNew && 'New'].filter(Boolean).join(' · ')
  return { name, badge, label: badge ? name + ' · ' + badge : name }
}

export function groupParts(stems, active = []) {
  const groups = new Map()
  for (const id of sortStems(stems)) {
    const { label, type } = stemInfo(id)
    if (!groups.has(label)) groups.set(label, { label, type, versions: [] })
    groups.get(label).versions.push({ id, source: sourceName(id) })
  }
  return [...groups.values()].flatMap(({ label, type, versions }) => {
    // Older sessions could layer versions. Keep those mixes intact and
    // offer independent removal until only one version is active.
    const selected = versions.filter(({ id }) => active.includes(id))
    if (selected.length > 1) {
      return versions.map((version) => ({
        label: label + ' · ' + version.source, type, versions: [version],
      }))
    }
    return [{ label, type, versions }]
  })
}

// Both the mixer shortcuts and the stem manager should restore the last
// source the listener used, even when another version is recommended.
export function mixParts(stems, ids, lastSources = {}) {
  return groupParts(stems, ids).map((group) => {
    const { label, versions } = group
    const active = versions.find(({ id }) => ids.includes(id))
    const preferred = versions.find(({ id }) => id === lastSources[label])
      || versions.find(({ id }) => id.startsWith('base_vocal'))
      || versions[0]
    return { ...group, active, preferred }
  })
}

export function partNames(stems) {
  const labels = {}
  for (const { label, versions } of groupParts(stems)) {
    for (const { id, source } of versions) {
      labels[id] = versions.length > 1 ? label + ' · ' + source : label
    }
  }
  return labels
}

const splits = {
  vocal_instrumental: ['Vocals and instrumental', 'Isolate the singing and the backing track.'],
  lead_backing: ['Lead and backing vocal separation', 'Separate the lead voice from harmonies.'],
  male_female: ['Male and female vocal separation', 'Split a duet into two vocal tracks.'],
  male_female_secondary: ['Male and female vocal separation · Alternate', 'Try a different model for the same two parts.'],
  htdemucs_4s: ['Four parts', 'Vocals, drums, bass and other instruments.'],
  htdemucs_6s: ['Six parts', 'Vocals, drums, bass, guitar, piano and other instruments.'],
}

export function splitInfo(module) {
  const [label, detail] = splits[module.id] || [module.description || module.id, module.outputs?.join(', ')]
  return { label, detail }
}
