// Recovery owns an interrupted job, including after it has been resumed or
// discarded. Retrying the original upload would create a second project.
export function stoppedRequest(assignedId, error, snapshot) {
  const reason = error.response?.data
  if (reason?.cancelled) return { state: 'cancelled', error: error.userMessage, file: undefined }
  if (reason?.unavailable) {
    return { state: 'unavailable', error: error.userMessage, resultId: reason.project_id, file: undefined }
  }
  if (reason?.recovery_job_id) return null
  // A disconnected request may leave the engine running. Check the server
  // before offering Retry, even if the final response never reached us.
  const projectId = reason?.project_id || assignedId
  if (projectId && snapshot?.projectId === projectId) return null
  return {
    state: 'error', code: reason?.code || error.code,
    error: error.userMessage || error.message || 'Separation failed.',
    ...(reason?.youtube_browsers && { youtubeBrowsers: reason.youtube_browsers }),
  }
}

// Resolve both IDs at drop time. A waiting song may have started during the drag.
export function moveWaiting(items, id, targetId) {
  if (id === targetId) return items
  const waiting = items.filter((item) => item.state === 'waiting')
  const from = waiting.findIndex((item) => item.id === id)
  const to = waiting.findIndex((item) => item.id === targetId)
  if (from < 0 || to < 0) return items

  const [moved] = waiting.splice(from, 1)
  waiting.splice(to, 0, moved)
  let index = 0
  return items.map((item) => item.state === 'waiting' ? waiting[index++] : item)
}
