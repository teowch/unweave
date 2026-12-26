import test from 'node:test'
import assert from 'node:assert/strict'
import { readYouTubeCookies, YOUTUBE_VERIFICATION } from './youtube.js'
import { stoppedRequest } from './separationQueue.js'

const base = 'http://127.0.0.1:5000/session'
const header = '# Netscape HTTP Cookie File'
const entry = '#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t0\tTEST\tmock-value'

test('only YouTube entries reach the local backend', async () => {
  const entries = [
    header, '# comment', entry, entry.replace('.youtube.com', '.other.example'),
    entry.replace('.youtube.com', '.notyoutube.com'), entry.replace('.youtube.com', '.youtube.com.example'),
  ]
  const file = new File([entries.join('\r\n')], 'cookies.txt')
  assert.equal(await readYouTubeCookies(file, base), header + '\n' + entry)
})

test('remote engines cannot request a cookie file', async () => {
  let read = false
  const file = { text: () => { read = true } }
  await assert.rejects(readYouTubeCookies(file, 'https://localhost.example.com'), /local Unweave/)
  assert.equal(read, false)
})

test('invalid cookie files and server challenges offer the same retry options', async () => {
  for (const data of ['{}', header, entry, 'x'.repeat(1024 * 1024 + 1)]) {
    await assert.rejects(readYouTubeCookies(new File([data], 'cookies.txt'), base), (error) => {
      const stopped = stoppedRequest(undefined, error, null)
      return stopped.code === YOUTUBE_VERIFICATION && !stopped.error.includes('mock-value')
    })
  }
  const response = { data: { code: YOUTUBE_VERIFICATION, project_id: 'blocked' } }
  const stopped = stoppedRequest('blocked', { response, userMessage: 'Sign in' }, null)
  assert.equal(stopped.code, YOUTUBE_VERIFICATION)
  assert.equal(stopped.error, 'Sign in')
})
