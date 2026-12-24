import test from 'node:test'
import assert from 'node:assert/strict'
import { combined, envelope } from './wave.js'
import { mixVolumes } from './listening.js'

test('the timeline uses the loudest peak across both channels for each time bin', () => {
  const data = { peaks: [[-0.25, 0.5, -0.75, 0.5, -0.5, 0.25, -0.125, 0.25],
                         [-0.25, 0.25, -0.25, 0.5, -0.5, 1, -0.25, 0.25]] }
  assert.deepEqual([...envelope(data, 2)], [0.75, 1])
})

test('the overview and the last opened card use unity gain for untouched and pan-only parts', () => {
  const peaks = { vocal: Float32Array.of(0.25), bass: Float32Array.of(0.5), guitar: Float32Array.of(1) }
  const gains = mixVolumes(Object.keys(peaks), { bass: { pan: 0.2 }, guitar: { muted: true } }, 1)
  assert.equal(combined(peaks, gains)[0], 0.75)
  const solo = mixVolumes(Object.keys(peaks), { bass: { solo: true, vol: 0.5 } }, 1)
  assert.equal(combined(peaks, solo)[0], 0.25)
})

test('missing peaks do not affect parts that have loaded', () => {
  const peaks = { bass: Float32Array.of(0.25) }
  assert.equal(combined(peaks, { vocal: 1, bass: 1 })[0], 0.25)
  assert.equal(combined(peaks, { bass: 0 })[0], 0)
})
