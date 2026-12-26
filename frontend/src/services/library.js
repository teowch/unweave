export const ALL = 'all'
export const FAVORITES = 'favorites'

export function membership(group, ids) {
  const existing = new Set(group.songIds)
  const count = ids.reduce((n, id) => n + Number(existing.has(id)), 0)
  if (!count) return false
  return count === ids.length ? true : 'mixed'
}

export function applyMembership(groups, { groupId, ids, checked }) {
  return groups.map(group => {
    if (group.id !== groupId) return group
    const members = new Set(group.songIds)
    for (const id of ids) {
      if (checked) members.add(id)
      else members.delete(id)
    }
    return members.size === group.songIds.length ? group : { ...group, songIds: [...members] }
  })
}

export function copyName(name, groups) {
  const taken = new Set(groups.map(group => group.name.toLowerCase()))
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? ' (copy)' : ' (copy ' + i + ')'
    const candidate = Array.from(name).slice(0, 60 - suffix.length).join('').trimEnd() + suffix
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
}

export function libraryGroups(songs, collections) {
  const byId = new Map(songs.map(song => [song.id, song]))
  return [
    { id: ALL, name: 'All songs', songs },
    ...collections.map(group => ({
      ...group,
      songs: group.songIds.map(id => byId.get(id)).filter(Boolean),
    })),
  ]
}

export function songList(group, { search, sort }, recent, flattenRecent) {
  const query = search.trim().toLowerCase()
  const opened = new Map(recent.map((id, i) => [id, i]))
  // History is already newest first. Keep the saved manual order independent of sorting.
  const rows = group.songs.filter(song => song.name.toLowerCase().includes(query))
  if (sort === 'title') rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  if (sort === 'date' && group.id !== ALL) rows.sort((a, b) => b.date.localeCompare(a.date))
  if (sort === 'recent') rows.sort((a, b) => (opened.get(a.id) ?? Infinity) - (opened.get(b.id) ?? Infinity))
  if (group.id === ALL && !query && !flattenRecent) {
    const byId = new Map(rows.map(song => [song.id, song]))
    const last = recent.find(id => byId.has(id))
    if (last) return { last: byId.get(last), rows: rows.filter(song => song.id !== last) }
  }
  return { rows }
}

export function selectSong(visible, id, selection, { shiftKey, ctrlKey, metaKey }) {
  const { ids = [], anchor, viaButton = false } = selection ?? {}
  if (shiftKey) {
    // Keep the same starting point as the range grows, shrinks or changes direction.
    const start = Math.max(0, visible.findIndex(song => song.id === anchor))
    const end = visible.findIndex(song => song.id === id)
    if (end < 0) return selection
    const range = visible.slice(Math.min(start, end), Math.max(start, end) + 1).map(song => song.id)
    const next = ctrlKey || metaKey ? [...new Set([...ids, ...range])] : range
    return { ids: next, anchor: visible[start].id, viaButton }
  }
  if (!ids.includes(id)) return { ids: [...ids, id], anchor: id, viaButton }
  const next = ids.filter(songId => songId !== id)
  if (!next.length && !viaButton) return null
  return { ids: next, anchor: id === anchor ? next.at(-1) : anchor, viaButton }
}

export function moveItem(items, from, to) {
  const index = items.indexOf(to)
  if (index < 0 || from === to || !items.includes(from)) return items
  const order = items.filter(item => item !== from)
  order.splice(index, 0, from)
  return order
}

export function moveCollection(collections, from, to) {
  const custom = id => collections.find(group => group.id === id && id !== FAVORITES && id !== ALL)
  return moveItem(collections, custom(from), custom(to))
}
