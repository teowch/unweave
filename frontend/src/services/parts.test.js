import test from 'node:test'
import assert from 'node:assert/strict'
import { groupParts, partNames, splitInfo } from './parts.js'
import { mixDescription } from './studio.js'

const six = 'vocals_htdemucs_6s.vocal.flac'
const four = 'vocals_htdemucs.vocal.flac'
const backing = 'backing_vocals.vocal.flac'
const lead = 'lead_vocals.vocal.flac'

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
