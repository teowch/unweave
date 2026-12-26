import { useEffect, useRef, useState } from 'react'
import { deleteTrack, renameTrack } from '../../services/api'
import { markRecent } from '../../services/studio'

export default function SongDialog({ song, action, processing, onSave, onClose }) {
  const dialog = useRef()
  const field = useRef()
  const [name, setName] = useState(song.name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const remove = action === 'delete'
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    field.current?.select()
    return () => node.close()
  }, [])
  async function submit(e) {
    e.preventDefault()
    if (busy || (remove && processing)) return
    setBusy(true)
    try {
      if (remove) {
        await deleteTrack(song.id)
        markRecent(song.id, true)
      } else await renameTrack(song.id, name.trim())
      await onSave(remove)
      onClose()
    } catch (e) {
      setError(e.userMessage || 'Could not update this song.')
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="edit-song-title"
      className="edit-panel"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
    >
      <form onSubmit={submit}>
        <h3 id="edit-song-title">{remove ? 'Delete song?' : 'Rename song'}</h3>
        {remove ? (
          <p>Delete “{song.name}”, its mix and its separated files from your library? This cannot be undone.</p>
        ) : (
          <label>
            Song name
            <input ref={field} maxLength={80} required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        {remove && processing && <p role="alert">Wait for this song’s separation to finish or remove it from the queue first.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="actions flex">
          <button type="button" className="soft" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            className={remove ? 'danger' : 'solid'}
            disabled={busy || (remove && processing) || (!remove && (!name.trim() || name.trim() === song.name))}
          >
            {remove ? 'Delete' : 'Save'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
