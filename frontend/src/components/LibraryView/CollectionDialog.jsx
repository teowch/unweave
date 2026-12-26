import { useEffect, useRef, useState } from 'react'
import { ALL, FAVORITES, copyName } from '../../services/library'
import Cover from '../common/Cover'
import Icon from '../common/Icon'

export default function CollectionDialog({ dialog, group, groups, songs, library, onClose, onDone }) {
  const ref = useRef(null)
  const [mode, setMode] = useState(dialog.mode)
  const renaming = mode === 'edit' || mode === 'rename'
  const copying = mode === 'duplicate'
  const [name, setName] = useState(() => copying ? copyName(group.name, groups) : renaming ? group.name : '')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState([])
  const { saving, error, clearError } = library
  const naming = renaming || copying || mode === 'create'
  const ids = copying ? group.songIds : dialog.ids || []
  const titles = {
    edit: 'Edit collection', create: 'New collection', delete: 'Delete collection?',
    rename: 'Rename collection', duplicate: group.id === FAVORITES ? 'Save as collection' : 'Duplicate collection',
    pick: 'Add songs to ' + group.name,
  }
  const labels = {
    edit: 'Save', create: 'Create', delete: 'Delete',
    rename: 'Rename', duplicate: group.id === FAVORITES ? 'Create' : 'Duplicate',
    pick: picked.length ? 'Add ' + picked.length + (picked.length === 1 ? ' song' : ' songs') : 'Add songs',
  }
  useEffect(() => {
    const node = ref.current
    node.showModal()
    return () => node.close()
  }, [])
  useEffect(() => {
    ref.current.querySelector('input')?.select()
  }, [mode])

  async function submit(e) {
    e.preventDefault()
    if (saving) return
    if (mode === 'create' || copying) {
      const created = await library.create(name.trim(), ids)
      if (created) onDone(created.id)
    } else if (mode === 'delete') {
      if (await library.remove(group)) onDone(ALL)
    } else if (renaming) {
      if (await library.update(group.id, { name: name.trim() }, 'Collection renamed')) onDone()
    } else if (mode === 'pick' && picked.length) {
      if (await library.add(group, picked)) onDone(group.id)
    }
  }

  const existing = new Set(group.songIds)
  const choices = mode === 'pick' ? songs.filter(song => !existing.has(song.id)
    && song.name.toLowerCase().includes(query.trim().toLowerCase())) : []
  return (
    <dialog ref={ref} className="edit-panel collection-dialog" aria-labelledby="collection-title"
      onCancel={e => { e.preventDefault(); if (!saving) onClose() }}>
      <form onSubmit={submit}>
        <h3 id="collection-title">{titles[mode]}</h3>
        {naming && (
          <label>
            Collection name
            <input value={name} required maxLength={60} onChange={e => { clearError(); setName(e.target.value) }} />
          </label>
        )}
        {mode === 'delete' && <p>Delete “{group.name}”? Its songs and mixes will stay in your library.</p>}
        {mode === 'pick' && (
          <>
            <input type="search" aria-label="Search library" placeholder="Search library"
              value={query} onChange={e => setQuery(e.target.value)} />
            <div className="collection-options">
              {choices.map(song => {
                const selected = picked.includes(song.id)
                return (
                  <button type="button" key={song.id} aria-pressed={selected} disabled={saving}
                    onClick={() => setPicked(selected ? picked.filter(id => id !== song.id) : [...picked, song.id])}>
                    <Cover song={song} /><span className="group-name">{song.name}</span>
                    <span className="song-check">{selected && <Icon name="check" size={14} />}</span>
                  </button>
                )
              })}
              {!choices.length && <p>{query ? 'No matching songs.' : 'All songs are already in this collection.'}</p>}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions flex">
          {mode === 'edit' && (
            <button type="button" className="delete-collection" disabled={saving}
              onClick={() => { clearError(); setMode('delete') }}>Delete</button>
          )}
          <button type="button" className="soft" disabled={saving} onClick={onClose}>Cancel</button>
          <button className={mode === 'delete' ? 'danger' : 'solid'} disabled={saving || (naming && !name.trim())
            || (renaming && name.trim() === group.name) || (mode === 'pick' && !picked.length)}>
            {labels[mode]}
          </button>
        </div>
      </form>
    </dialog>
  )
}
