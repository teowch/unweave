import test from 'node:test'
import assert from 'node:assert/strict'
import { moveWaiting } from './separationQueue.js'

const a = { id: 'a', state: 'waiting', file: {} }
const b = { id: 'b', state: 'waiting', projectId: 'existing-song' }
const c = { id: 'c', state: 'waiting', url: 'source' }
const running = { id: 'active', state: 'running' }
const stopped = { id: 'failed', state: 'error' }
const items = Object.freeze([running, a, stopped, b, c])

test('process next promotes a song without swapping the other requests', () => {
  const result = moveWaiting(items, c.id, a.id)
  assert.deepEqual(result, [running, c, stopped, a, b])
  assert.equal(result[3].file, a.file)
})

test('dragging down inserts at the target position and keeps non-waiting rows in place', () => {
  assert.deepEqual(moveWaiting(items, a.id, c.id), [running, b, stopped, c, a])
  assert.deepEqual(moveWaiting(items, b.id, c.id), [running, a, stopped, c, b])
})

test('drops are ignored if the song or target started or disappeared during the drag', () => {
  for (const id of [running.id, stopped.id, 'removed', a.id]) {
    assert.equal(moveWaiting(items, id, a.id), items)
    assert.equal(moveWaiting(items, a.id, id), items)
  }
})
