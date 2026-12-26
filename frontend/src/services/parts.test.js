import test from 'node:test'
import assert from 'node:assert/strict'
import { groupParts, mixParts, partNames, resolveMix, splitInfo, versionInfo } from './parts.js'
import { mixDescription } from './studio.js'

const six = 'vocals_htdemucs_6s.vocal.flac'
const four = 'vocals_htdemucs.vocal.flac'
const backing = 'backing_vocals.vocal.flac'
const lead = 'lead_vocals.vocal.flac'
const dedicated = 'base_vocals.vocal.flac'

test('the recommended source and a new source are labeled independently of the active version', () => {
  const [vocals] = mixParts([six, dedicated], [six])
  assert.equal(vocals.active.id, six)
  assert.equal(vocals.preferred.id, dedicated)
  assert.equal(vocals.versions[0].id, dedicated)
  assert.equal(versionInfo(vocals.active).label, 'Vocals from the band split')
  assert.equal(versionInfo(vocals.active, true).badge, 'New')
  assert.equal(versionInfo(vocals.preferred).label, 'Vocal isolation · Recommended')
  assert.equal(versionInfo(vocals.preferred, true).badge, 'Recommended · New')
})

test('the mixer describes the vocal source and distinguishes multiple band splits', () => {
  const [vocals] = mixParts([dedicated, six, four], [dedicated])
  const [isolation, band, basic] = vocals.versions.map((v) => versionInfo(v, false, vocals.versions))
  assert.match(isolation.detail, /isolate singing/)
  assert.match(band.detail, /guitar and piano/)
  assert.match(basic.detail, /one track for all other instruments/)
  assert.notEqual(band.name, basic.name)
  assert.notEqual(band.shortName, basic.shortName)
})

for (const label of ['Drums', 'Bass']) {
  test(label + ' defaults to the six-part source and preserves explicit four-part choices', () => {
    const type = label.toLowerCase()
    const original = type + '_htdemucs.' + type + '.flac'
    const preferred = type + '_htdemucs_6s.' + type + '.flac'
    const files = [original, preferred]
    const settings = { vol: 0.7, pan: 0.35, muted: true }
    const saved = { ids: [original], states: { [original]: settings } }
    const lastSources = { [label]: original }
    const [group] = mixParts(files, [], lastSources)
    assert.equal(group.preferred.id, preferred)
    assert.equal(group.versions[0].id, preferred)
    assert.equal(versionInfo(group.preferred, false, group.versions).label, label + ' from the 6-part split · Default')
    assert.equal(versionInfo(group.versions[1]).badge, '')
    assert.deepEqual(resolveMix(files).ids, [preferred])
    const updated = resolveMix(files, saved)
    assert.deepEqual(updated.ids, [preferred])
    assert.deepEqual(updated.states[preferred], settings)
    assert.deepEqual(resolveMix(files, { ...saved, lastSources }).ids, [original])
    assert.deepEqual(resolveMix(files, { ...saved, states: { [original]: { locked: true } } }).ids, [original])
    assert.deepEqual(resolveMix([original], updated).ids, [original])
    assert.deepEqual(resolveMix(files, { ids: [] }).ids, [])
  })
}

test('re-adding a part prefers the recommended source, then its last available version', () => {
  const lastSources = { Vocals: six }
  const [removed] = mixParts([six, dedicated], [], lastSources)
  assert.equal(removed.active, undefined)
  assert.equal(removed.preferred.id, dedicated)
  assert.equal(mixParts([four, six], [], lastSources)[0].preferred.id, six)
  assert.equal(mixParts([dedicated, four], [], lastSources)[0].preferred.id, dedicated)
  assert.equal(mixParts([four], [], lastSources)[0].preferred.id, four)
})

test('the recommended vocal replaces the preset vocal without adding extra tracks', () => {
  const bass = 'bass_htdemucs_6s.bass.flac'
  const files = [six, bass, dedicated, 'base_instrumental.instrumental.flac', lead, backing]
  assert.deepEqual(resolveMix(files).ids, [dedicated, bass])
  assert.deepEqual(resolveMix([four, dedicated]).ids, [dedicated])
  assert.deepEqual(resolveMix(files, { ids: [bass, lead, backing] }).ids, [bass, lead, backing])
  assert.deepEqual(resolveMix(files, { ids: [] }).ids, [])
  assert.deepEqual(resolveMix([six, bass]).ids, [six, bass])
})

test('a newly available recommendation keeps the mixer settings and respects deliberate choices', () => {
  const files = [six, dedicated]
  const settings = { vol: 0.6, pan: -0.5, muted: true, solo: false }
  const saved = { ids: [six], states: { [six]: settings }, position: 54 }
  const next = resolveMix(files, saved)
  assert.deepEqual(next.ids, [dedicated])
  assert.deepEqual(next.states[dedicated], settings)
  assert.equal(next.position, 54)
  assert.deepEqual(saved.ids, [six])
  assert.deepEqual(resolveMix(files, { ...saved, lastSources: { Vocals: six } }).ids, [six])
  assert.deepEqual(resolveMix(files, { ...saved, states: { [six]: { locked: true } } }).ids, [six])
  assert.deepEqual(resolveMix(files, { ids: files }).ids, files)
  assert.deepEqual(resolveMix([six], next).ids, [six])
  assert.deepEqual(resolveMix([lead, backing], next).ids, [])
})

test('versions of one instrument share a row while distinct vocal parts stay separate', () => {
  const files = [six, four, 'base_vocals.vocal.flac', backing, lead]
  const groups = groupParts(files, [six])
  assert.equal(groups.length, 3)
  const vocals = groups.find(group => group.label === 'Vocals')
  assert.deepEqual(vocals.versions.map(option => option.id).sort(), [six, four, files[2]].sort())
  assert.equal(partNames(files)[lead], 'Lead vocals')
  assert.equal(partNames(files)[six], 'Vocals · 6-part split')
  assert.equal(partNames(files)[four], 'Vocals · 4-part split')
  assert.equal(partNames([six])[six], 'Vocals')
})

test('alternate duet outputs map to the same instrument and retain distinct export names', () => {
  const files = ['male_secondary.vocal.flac', 'male_vocals.vocal.flac', 'female_secondary.vocal.flac']
  assert.equal(groupParts(files).length, 2)
  assert.equal(partNames(files)[files[0]], 'Male vocals · Alternate')
  assert.equal(partNames(files)[files[1]], 'Male vocals · Standard')
  assert.equal(partNames(files)[files[2]], 'Female vocals')
})

test('existing layered mixes keep both versions individually removable', () => {
  const files = [six, four]
  const layered = groupParts(files, files)
  assert.equal(layered.length, 2)
  assert.equal(layered[0].versions.length, 1)
  assert.notEqual(layered[0].label, layered[1].label)
  assert.equal(groupParts(files, [four]).length, 1)
})

test('mix summary reflects selected parts and prioritizes solo and mute', () => {
  const files = [six, backing, lead]
  assert.equal(mixDescription([], {}, files), 'No parts in mix')
  assert.equal(mixDescription([six], {}, files), '1 part in mix')
  assert.equal(mixDescription([lead, backing], {}, files), '2 parts in mix')
  assert.equal(mixDescription(files, {}, files), 'All parts')
  assert.equal(mixDescription([six], { [six]: { muted: true } }, files), '1 muted')
  assert.equal(mixDescription([six], { [six]: { solo: true } }, files), '1 soloed')
})

test('a new model can use its catalog labels without a frontend mapping', () => {
  assert.deepEqual(splitInfo({ id: 'extra', description: 'Strings', outputs: ['Cello', 'Violin'] }),
    { label: 'Strings', detail: 'Cello, Violin' })
})
