import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { read } from '../../services/studio'
import { PageHeader } from '../common/Header'
import Icon from '../common/Icon'
import TrackCard from './TrackCard'
import CurrentProcessing from '../CurrentProcessing/CurrentProcessing'
import SongDialog from '../common/SongDialog'
import { useSongActions } from './useSongActions'
import './LibraryView.css'

function SongHint({ input }) {
  return (
    <div id="song-hint" className="song-hint">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.75"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <g style={{ display: input !== 'mouse' ? 'none' : undefined }}>
          <rect x="5" y="2" width="14" height="20" rx="7" />
          <path d="M12 2v8H5M12 10h7" />
          <path d="M12 2a7 7 0 0 1 7 7v1h-7Z" fill="currentColor" stroke="none" />
        </g>
        <g style={{ display: input !== 'touch' ? 'none' : undefined }}>
          <path d="M4 8a5 5 0 1 1 10 0M7 15V7a2 2 0 0 1 4 0v5m0-2a1.8 1.8 0 0 1 3.6 0v2m0-1a1.8 1.8 0 0 1 3.5.3v1.8m0-.8a1.7 1.7 0 0 1 3.4.3v3.5c0 4-2 6-6 6h-2.8a6 6 0 0 1-4.6-2l-5-5a1.8 1.8 0 0 1 2.6-2.5L7 14" />
        </g>
        <g style={{ display: input !== 'keyboard' ? 'none' : undefined }}>
          <rect x="1.5" y="5" width="21" height="14" rx="2.5" />
          <path d="M5 9h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1M5 12h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1M8 15.5h8" />
        </g>
      </svg>
      {input === 'touch'
        ? 'Touch and hold a song to rename or delete it.'
        : input === 'keyboard'
          ? 'Press Shift + F10 to rename or delete a song.'
          : 'Right-click a song to rename or delete it.'}
    </div>
  )
}

export default function LibraryView({ items, refresh, loading, error, queue, processingError, dismiss }) {
  const navigate = useNavigate()
  const [edit, setEdit] = useState(null)
  const [search, setSearch] = useState('')
  const [dragging, setDragging] = useState(false)
  const { input, setInput, handlers } = useSongActions(setEdit)
  const current = items.find((item) => item.id === queue.status?.projectId)
  const available = items.filter((item) => item !== current)
  const recent =
    !queue.status &&
    !search &&
    read('recent', [])
      .map((id) => available.find((item) => item.id === id))
      .find(Boolean)
  const rest = available.filter(
    (item) => item !== recent && item.name.toLowerCase().includes(search.toLowerCase().trim()),
  )
  function card(item, last = false) {
    return (
      <TrackCard
        key={item.id}
        item={item}
        recent={last}
        action={handlers(item, () => navigate('/library/' + item.id))}
      />
    )
  }
  return (
    <div
      className="studio songs-page"
      onPointerDown={(e) => setInput(e.pointerType === 'touch' ? 'touch' : 'mouse')}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' && input !== 'mouse') setInput('mouse')
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const { files } = e.dataTransfer
        if (files.length) {
          navigate('/split', { state: files.length === 1 ? { file: files[0] } : { multipleFiles: true } })
        }
      }}
    >
      <section className="library" aria-label="Songs">
        <PageHeader title="Songs">
          {items.length > 0 && <SongHint input={input} />}
          <button
            className={'solid push' + (dragging ? ' over' : '')}
            data-do="add"
            onClick={() => navigate('/split')}
          >
            <Icon name="add" size={18} /> Add song
          </button>
        </PageHeader>
        {processingError && (
          <p className="error" role="alert">
            {processingError}
          </p>
        )}
        <CurrentProcessing queue={queue} song={current} handlers={handlers} />
        {error ? (
          <div className="empty-library" role="alert">
            <p>Could not load your songs.</p>
            <button className="soft" onClick={refresh}>
              Retry
            </button>
          </div>
        ) : loading ? (
          <p role="status">Loading songs…</p>
        ) : !items.length && !queue.status && !queue.items.length ? (
          <div className="empty-library">
            <Icon name="music" size={28} />
            <h3>No songs yet</h3>
            <span className="small">Add a song to start mixing.</span>
          </div>
        ) : (
          <>
            {recent && (
              <section className="last-opened">
                <h3>Last opened</h3>
                <div className="resume-wrap">{card(recent, true)}</div>
              </section>
            )}
            {(rest.length > 0 || search || available.length >= 8) && (
              <div className="list-head flex">
                {(recent || queue.status || search) && (
                  <h3>
                    {search
                      ? 'Search results'
                      : queue.status && !queue.status.isFinished
                        ? 'Available to mix'
                        : 'Other songs'}
                  </h3>
                )}
                {(available.length >= 8 || search) && (
                  <input
                    className="push"
                    aria-label="Search songs"
                    type="search"
                    placeholder="Search songs"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                )}
              </div>
            )}
            {rest.map((item) => card(item))}
            {!rest.length && search && <p>No matching songs.</p>}
          </>
        )}
        {edit && (
          <SongDialog
            {...edit}
            onClose={() => setEdit(null)}
            onSave={async (removed) => {
              if (removed && edit.song.id === current?.id) await dismiss(true)
              await refresh()
            }}
          />
        )}
      </section>
    </div>
  )
}
