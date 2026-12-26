import test from 'node:test'
import assert from 'node:assert/strict'
import { moveWaiting, stoppedRequest } from './separationQueue.js'

const a = { id: 'a', state: 'waiting', file: {} }
const b = { id: 'b', state: 'waiting', projectId: 'existing-song' }
const c = { id: 'c', state: 'waiting', url: 'source' }
const running = { id: 'active', state: 'running' }
const stopped = { id: 'failed', state: 'error' }
const items = Object.freeze([running, a, stopped, b, c])

const failure = (data) => ({ userMessage: 'Separation failed.', response: { data } })

test('a recovered or discarded import leaves no retry even if its response arrived late', () => {
  const error = failure({ project_id: 'new-song', recovery_job_id: 'recovered' })
  assert.equal(stoppedRequest(undefined, error, null), null)
  assert.equal(stoppedRequest('new-song', error, { projectId: 'next-song' }), null)
})

test('the engine can still own a separation after its request disconnects', () => {
  const error = new Error('Connection lost')
  assert.equal(stoppedRequest(b.projectId, error, { projectId: b.projectId, state: 'awaiting_recovery' }), null)
  assert.equal(stoppedRequest('new-song', error, { projectId: 'new-song', state: 'running' }), null)
  assert.equal(stoppedRequest(b.projectId, error, { projectId: 'different-song' }).state, 'error')
  assert.equal(stoppedRequest(undefined, error, { projectId: 'unrelated' }).state, 'error')
  assert.equal(stoppedRequest(undefined, error, null).state, 'error')
})

test('ordinary failures keep Retry, cancellations and unavailable parts keep their own actions', () => {
  const failed = failure({ project_id: 'new-song' })
  assert.equal(stoppedRequest(undefined, failed, { projectId: 'different-song' }).state, 'error')
  assert.equal(stoppedRequest(undefined, failed, null).state, 'error')
  assert.equal(stoppedRequest(b.projectId, failure({ project_id: b.projectId }), null).state, 'error')
  const cancelled = stoppedRequest(undefined, failure({ cancelled: true }), null)
  assert.equal(cancelled.state, 'cancelled')
  assert.equal(cancelled.file, undefined)
  const saved = stoppedRequest(undefined, failure({ unavailable: true, project_id: 'partial' }), null)
  assert.equal(saved.state, 'unavailable')
  assert.equal(saved.resultId, 'partial')
})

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
