import { useState } from 'react'
import { runModules } from '../services/api'

// The request belongs to the song, so closing Parts does not stop progress
// updates or discard newly separated files.
export function useAdditionalSeparation({ track, status, onProjectRefresh, checkProcessing, dismissCompleted }) {
  const [page, setPage] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [added, setAdded] = useState([])
  const active = status && !status.isFinished
  const running = active && status.projectId === track.id
  const busy = pending || running
  const progress = running ? status.overallProgress : null
  const blocked = active && !running
  const badge = busy ? (progress === null ? '…' : progress + '%') : added.length ? 'New' : error ? '!' : ''

  async function start(modules) {
    if (!modules.length || busy || blocked) return
    setPending(true)
    setError('')
    setAdded([])
    let timer
    try {
      // As with a queued import, acknowledge the previous result before
      // starting a new job. A completed job still holds the backend slot.
      if (status?.isFinished && !(await dismissCompleted())) {
        setError('Could not clear the previous result. Try again.')
        return
      }
      // The POST resolves on completion. Subscribe to the same active job
      // as Songs once the server has admitted the request.
      timer = setTimeout(() => checkProcessing(), 500)
      await runModules(track.id, modules)
      const updated = await onProjectRefresh()
      if (updated) {
        setAdded(updated.stems.filter((id) => !track.stems.includes(id)))
        setPage((current) => current && 'mix')
      }
    } catch (err) {
      setError(err.response?.status === 409
        ? 'Another separation is running. Try again when it finishes.'
        : 'Could not separate these parts. Check the original recording and try again.')
    } finally {
      clearTimeout(timer)
      await checkProcessing()
      setPending(false)
    }
  }

  function close() {
    setPage(null)
    setAdded([])
    if (!pending) setError('')
  }
  return { page, setPage, close, badge, busy, blocked, progress, error, added, start }
}
