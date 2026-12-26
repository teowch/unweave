import { outputSets, sortStems, stemInfo } from './listening.js'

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

function isRecommended({ id }) {
  return id.startsWith('base_vocals.vocal.')
}

function isDefaultSource(version) {
  return isRecommended(version)
    || version.id.startsWith('drums_htdemucs_6s.drums.')
    || version.id.startsWith('bass_htdemucs_6s.bass.')
}

function sourceDescription(version, versions) {
  if (isRecommended(version)) {
    return {
      name: 'Vocal isolation',
      detail: 'Uses a model designed to isolate singing.',
    }
  }
  const { source } = version
  if (source !== '6-part split' && source !== '4-part split') return { name: source }

  const { label } = stemInfo(version.id)
  const six = source === '6-part split'
  const multipleSplits = versions.some((v) => v.source === (six ? '4-part split' : '6-part split'))
  const split = multipleSplits ? source : 'band split'
  const shortName = multipleSplits ? (six ? 'Band split (6)' : 'Band split (4)') : 'Band split'
  if (label === 'Vocals') {
    return {
      name: 'Vocals from the ' + split,
      shortName,
      detail: six
        ? 'Extracted alongside drums, bass, guitar and piano.'
        : 'Extracted alongside drums, bass and one track for all other instruments.',
    }
  }
  const name = label + ' from the ' + source
  if (label !== 'Other') return { name, shortName }
  const detail = six ? 'Guitar and piano have their own tracks.' : 'Guitar and piano share the Other track.'
  return { name, shortName, detail }
}

export function versionInfo(version, isNew = false, versions = []) {
  const preference = isRecommended(version) ? 'Recommended' : isDefaultSource(version) && 'Default'
  const { name, shortName = name, detail } = sourceDescription(version, versions)
  const badge = [preference, isNew && 'New'].filter(Boolean).join(' · ')
  return { name, shortName, detail, badge, label: badge ? name + ' · ' + badge : name }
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
    versions.sort((a, b) => Number(isDefaultSource(b)) - Number(isDefaultSource(a)))
    return [{ label, type, versions }]
  })
}

// Re-adding an instrument starts with its default source when available.
export function mixParts(stems, ids, lastSources = {}) {
  return groupParts(stems, ids).map((group) => {
    const { label, versions } = group
    const active = versions.find(({ id }) => ids.includes(id))
    const preferred = versions.find(isDefaultSource)
      || versions.find(({ id }) => id === lastSources[label])
      || versions[0]
    return { ...group, active, preferred }
  })
}

// A preset chooses the instruments. Only replace a matching active source,
// never add the instrumental or a second vocal to an existing mix.
export function resolveMix(stems, saved = {}) {
  const selected = saved.ids ?? outputSets(stems)[0]?.stems ?? []
  const groups = mixParts(stems, selected, saved.lastSources)
  const ids = []
  const states = { ...saved.states }
  for (const id of selected) {
    const group = groups.find(({ active }) => active?.id === id)
      || groups.find(({ active, label }) => !active && label === stemInfo(id).label)
    if (!group) continue
    const { active, preferred, label } = group
    const keep = states[id]?.locked || saved.lastSources?.[label] === id || !isDefaultSource(preferred)
    const source = active && keep ? active.id : preferred.id
    if (ids.includes(source)) continue
    ids.push(source)
    if (source !== id && states[id]) states[source] = states[id]
  }
  return { ...saved, ids, states }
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
