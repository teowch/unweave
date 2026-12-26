import { useEffect, useRef, useState } from 'react'

// One queue owns every request, even when the user leaves the mixer.
export function useAdditionalSeparation({ track, queue, onProjectRefresh }) {
  const [page, setPage] = useState(null)
  const [added, setAdded] = useState([])
  const { status, items, latest, running } = queue
  const seen = useRef(latest?.jobId)
  const active = status && !status.isFinished
  const current = active && status.projectId === track.id ? status : null
  const pending = items.find((item) => item.projectId === track.id)
  const waiting = pending?.state === 'waiting'
  const starting = running?.projectId === track.id
  const busy = !!current || waiting || starting
  const willQueue = active || items.some((item) => item.state === 'waiting')
  const progress = current?.overallProgress ?? null
  const error = pending?.error
  const failed = useRef(null)
  useEffect(() => {
    if (!error || failed.current === pending) return
    failed.current = pending
    // A later pass can fail after earlier parts were already saved.
    onProjectRefresh()
  }, [error, pending, onProjectRefresh])
  let actionLabel = track.original && track.available_modules.length ? 'Separate more' : null
  if (waiting) actionLabel = 'Separation queued'
  else if (busy) actionLabel = progress === null ? 'Separating…' : 'Separating · ' + progress + '%'
  else if (pending?.state === 'error') actionLabel = 'Retry separation'

  useEffect(() => {
    if (!latest || latest.jobId === seen.current) return
    seen.current = latest.jobId
    if (latest.projectId !== track.id || !latest.additional) return
    onProjectRefresh().then((updated) => {
      if (!updated) return
      setAdded(updated.stems.filter((id) => !track.stems.includes(id)))
      setPage((current) => current && 'mix')
    })
  }, [latest, onProjectRefresh, track])

  function start(modules) {
    if (!modules.length || busy) return
    if (pending) queue.change(pending.id, null)
    setAdded([])
    queue.enqueue({ projectId: track.id, name: track.name, original: track.original, modules })
  }

  function close() {
    setPage(null)
    setAdded([])
  }

  return { page, setPage, close, actionLabel, busy, waiting, willQueue, progress, error, added, start,
    current, modules: starting ? running.modules : pending?.modules }
}
