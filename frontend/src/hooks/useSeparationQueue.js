import { useCallback, useEffect, useRef, useState } from 'react'
import { processFile, processUrl, runModules } from '../services/api'
import { moveWaiting } from '../services/separationQueue'

// The backend accepts one job at a time. Files waiting for their turn remain
// File objects in this renderer and are never copied into persistent storage.
export function useSeparationQueue({ latest, active, finished, blocked, dismiss, start, hydrate, refresh }) {
  const [items, setItems] = useState([])
  const owner = useRef(null)
  const enqueue = useCallback((selection) => {
    setItems((old) => [...old, { ...selection, id: crypto.randomUUID(), state: 'waiting' }])
  }, [])
  const change = useCallback((id, patch) => {
    setItems((old) =>
      patch
        ? old.map((item) => (item.id === id ? { ...item, ...patch } : item))
        : old.filter((item) => item.id !== id),
    )
  }, [])

  const move = useCallback((id, targetId) => {
    setItems((old) => moveWaiting(old, id, targetId))
  }, [])

  const running = items.find((item) => item.state === 'running')
  const next = items.find((item) => item.state === 'waiting')
  useEffect(() => {
    if (!next || blocked || active || running || owner.current) return
    const run = async () => {
      owner.current = next.id
      change(next.id, { state: 'running' })
      try {
        if (finished && !(await dismiss()))
          throw new Error('Could not clear the previous result. Retry to continue.')
        await start(next.projectId || next.id)
        if (next.projectId) await runModules(next.projectId, next.modules)
        else if (next.file) await processFile(next.file, next.modules, next.id, next.name)
        else await processUrl(next.url, next.modules, next.id, next.name)
        await hydrate()
        await refresh()
        change(next.id, null)
      } catch (error) {
        const conflict = error.response?.data?.active_job
        if (conflict) {
          await start(conflict)
          change(next.id, { state: 'waiting' })
        } else {
          await hydrate()
          await refresh()
          const reason = error.response?.data
          change(next.id, {
            state: reason?.cancelled ? 'cancelled' : reason?.unavailable ? 'unavailable' : 'error',
            error: error.userMessage || error.message || 'Separation failed.',
            resultId: reason?.unavailable ? reason.project_id : null,
            file: reason?.cancelled || reason?.unavailable ? undefined : next.file,
          })
        }
      } finally {
        owner.current = null
      }
    }
    const timer = setTimeout(run, 0)
    return () => clearTimeout(timer)
  }, [active, blocked, change, dismiss, finished, hydrate, next, refresh, running, start])

  const processing = Boolean(running || active)
  useEffect(() => {
    if (!processing) return
    const timer = setInterval(() => hydrate(), 2400)
    return () => clearInterval(timer)
  }, [processing, hydrate])

  const pending =
    running && !active && !finished
      ? {
          projectId: running.projectId,
          additional: Boolean(running.projectId),
          projectName: running.name || running.url,
          currentStep: { label: 'Preparing audio' },
          overallProgress: 0,
          steps: [],
          state: 'starting',
        }
      : null
  const current = active || pending
  return {
    enqueue,
    latest,
    change,
    move,
    running,
    status: current && running
      ? { ...current, original: running.file?.name || running.original, projectName: running.name || current.projectName }
      : current || finished,
    items: items.filter((item) => item !== running),
  }
}
