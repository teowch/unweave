import { useEffect, useMemo, useRef, useState } from 'react'
import { createCollection, deleteCollection, getCollections, reorderCollections, updateCollection } from '../../services/api'
import { applyMembership, FAVORITES, moveCollection } from '../../services/library'

export function useCollections() {
  const [collections, setCollections] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const writing = useRef(Promise.resolve())
  const [changes, setChanges] = useState([])
  const visible = useMemo(() => changes.reduce(applyMembership, collections), [collections, changes])

  useEffect(() => {
    let active = true
    getCollections().then(
      data => { if (active) setCollections(data) },
      () => { if (active) setFailed(true) },
    )
    return () => { active = false }
  }, [attempt])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 4200)
    return () => clearTimeout(timer)
  }, [notice])

  function retry() {
    setFailed(false)
    setAttempt(n => n + 1)
  }

  function forgetSong(id) {
    setNotice(null)
    setCollections(groups => groups?.map(group => ({
      ...group, songIds: group.songIds.filter(songId => songId !== id),
    })) ?? null)
  }

  function commit(operation, message, undo) {
    setSaving(true)
    setError('')
    setNotice(null)
    // Serialize clicks so a quick second toggle cannot be dropped or saved out of order.
    const task = writing.current.then(operation).catch(e => {
      setError(e.response?.data?.error || 'Could not save your changes. Please try again.')
    })
    writing.current = task
    return task.then(result => {
      if (writing.current === task) {
        setSaving(false)
        if (message && result !== undefined) setNotice({ message, undo })
      }
      return result
    })
  }

  function create(name, ids) {
    return commit(async () => {
      const group = await createCollection(name, ids)
      setCollections(groups => [...groups, group])
      return group
    }, 'Collection created')
  }

  function remove(group) {
    return commit(async () => {
      await deleteCollection(group.id)
      setCollections(groups => groups.filter(item => item.id !== group.id))
      return true
    }, 'Collection deleted')
  }

  function update(id, change, message, inverse) {
    return commit(async () => {
      const saved = await updateCollection(id, change)
      setCollections(groups => groups.map(item => item.id === id ? saved : item))
      return saved
    }, message, inverse && (() => update(id, inverse, 'Change undone')))
  }

  function setMembership(groupId, ids, checked) {
    const change = { groupId, ids, checked }
    setChanges(pending => [...pending, change])
    return update(groupId, checked ? { add: ids } : { remove: ids })
      .finally(() => setChanges(pending => pending.filter(item => item !== change)))
  }

  function add(group, ids) {
    const existing = new Set(group.songIds)
    const added = ids.filter(id => !existing.has(id))
    if (!added.length) {
      setNotice({ message: 'Already in ' + group.name })
      return
    }
    const subject = ids.length > 1 ? added.length + (added.length === 1 ? ' song' : ' songs') + ' ' : ''
    return update(group.id, { add: added }, 'Added ' + subject + 'to ' + group.name, { remove: added })
  }

  function saveOrder(next, previous, undo) {
    return commit(async () => {
      setCollections(next)
      try {
        await reorderCollections(next.filter(group => group.id !== FAVORITES).map(group => group.id))
        return true
      } catch (error) {
        setCollections(previous)
        throw error
      }
    }, undo ? 'Collection order updated' : 'Change undone', undo)
  }

  function move(from, to) {
    const next = moveCollection(collections, from, to)
    if (next !== collections) return saveOrder(next, collections, () => saveOrder(collections, next))
  }

  return {
    collections: visible, failed, retry, saving, error, clearError: () => setError(''), notice,
    create, remove, update, add, move, forgetSong, setMembership,
  }
}
