import { useLayoutEffect, useRef, useState } from 'react'
import { groupParts } from '../../services/parts'
import { tone } from '../../services/studio'
import { LockIcon } from '../common/Icons'
import Icon from '../common/Icon'
import SeparateMore from './SeparateMore'
import './Parts.css'

function Part({ group, ids, states, change, download, added, icons }) {
  const { label, type, versions } = group
  const [preferred, setPreferred] = useState(null)
  const active = versions.find(({ id }) => ids.includes(id))
  const current = active || versions.find(({ id }) => id === preferred) || versions[0]
  const locked = !!active && states[current.id]?.locked
  const fresh = versions.some(({ id }) => added.includes(id))
  const title = locked ? 'Unlock ' + label + ' in the mixer to make changes' : current.id
  return (
    <div className="part-choice">
      <label title={title}>
        <input
          type="checkbox"
          aria-label={label + ' in mix'}
          checked={!!active}
          disabled={locked}
          onChange={() => {
            setPreferred(current.id)
            if (active) change(current.id, null)
            else change(null, current.id)
          }}
        />
        {icons && <span style={{ color: tone(type) }}>
          <Icon name={type === 'vocal' ? 'Vocals' : label} size={20} />
        </span>}
        <strong>{label}</strong>
        {locked && <LockIcon size={14} />}
        {fresh && <small>{versions.length > 1 ? 'New version' : 'New'}</small>}
      </label>
      {versions.length > 1 && (
        <select
          aria-label={label + ' version'}
          value={current.id}
          title={title}
          disabled={locked}
          onChange={(e) => {
            setPreferred(e.target.value)
            if (active) change(current.id, e.target.value)
          }}
        >
          {versions.map(({ id, source }) => (
            <option key={id} value={id}>{source}{added.includes(id) ? ' · New' : ''}</option>
          ))}
        </select>
      )}
      <button
        className="icon"
        aria-label={'Download ' + label}
        title={'Download ' + current.id}
        onClick={() => download(current.id)}
      >
        <Icon name="download" size={17} />
      </button>
    </div>
  )
}

export default function StemBrowser({ track, ids, states, change, onDownload, icons, job, suspended }) {
  const dialog = useRef(null)
  const [downloadError, setDownloadError] = useState(false)
  // A hidden modal still blocks the rest of the window. Release it while
  // comparing, keeping SeparateMore mounted with its current selections.
  useLayoutEffect(() => {
    if (suspended) return
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [suspended])
  const more = job.page === 'more'
  const close = () => dialog.current.close()
  async function download(id) {
    setDownloadError(false)
    if (!(await onDownload(id))) setDownloadError(true)
  }
  return (
    <dialog
      id="results-drawer"
      className="parts-dialog"
      ref={dialog}
      aria-labelledby="parts-title"
      onClose={(event) => { if (!suspended && !event.currentTarget.open) job.close() }}
      onClick={(event) => { if (event.target === event.currentTarget) close() }}
      onCancel={(event) => {
        if (more) {
          event.preventDefault()
          job.setPage('mix')
        }
      }}
    >
      <div className="studio parts-panel">
        {more ? (
          <SeparateMore track={track} job={job} back={() => job.setPage('mix')} close={close} />
        ) : (
          <>
            <header className="parts-heading">
              <h2 id="parts-title" tabIndex={-1} autoFocus>Parts</h2>
              {(track.available_modules.length > 0 || job.busy) && (
                <button className="soft more-parts" onClick={() => job.setPage('more')}>
                  <Icon name="separate" />
                  {job.busy ? 'Separating' + (job.progress === null ? '…' : ' · ' + job.progress + '%') : 'Separate more'}
                </button>
              )}
              <button className="icon" aria-label="Close parts" onClick={close}>
                <Icon name="close" size={20} />
              </button>
            </header>
            <section className="parts-body" aria-label="Parts in mix">
              {!track.stems.length && <p>No separated parts yet.</p>}
              {groupParts(track.stems, ids).map((group) => (
                <Part
                  key={group.label}
                  group={group}
                  ids={ids}
                  states={states}
                  change={change}
                  download={download}
                  added={job.added}
                  icons={icons}
                />
              ))}
            </section>
            {(downloadError || job.error) && (
              <p className="parts-notice" role="alert">
                {downloadError ? 'Could not download this file. Try again.' : job.error}
              </p>
            )}
            <footer className="parts-footer">
              {track.original && (
                <button className="download-original" title={track.original} onClick={() => download(track.original)}>
                  <Icon name="download" /> Download original
                </button>
              )}
              <span className="push" role="status">{ids.length} in mix</span>
              <button className="solid" onClick={close}>Done</button>
            </footer>
          </>
        )}
      </div>
    </dialog>
  )
}
