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
