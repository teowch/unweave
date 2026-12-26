import { useLayoutEffect, useRef, useState } from 'react'
import SourcePicker from './SourcePicker'
import { tone } from '../../services/studio'
import { LockIcon } from '../common/Icons'
import Icon from '../common/Icon'
import SeparateMore from './SeparateMore'
import './Parts.css'

function Part({ group, states, change, download, added, icons }) {
  const { label, type, versions, active, preferred } = group
  const [pending, setPending] = useState(null)
  const current = active || versions.find(({ id }) => id === pending) || preferred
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
            setPending(current.id)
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
        <SourcePicker label={label + ' version'} versions={versions} value={current.id}
          locked={locked} added={added} onChange={(id) => {
            setPending(id)
            if (active) change(current.id, id)
          }} />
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

export default function StemBrowser({ track, groups, ids, states, change, onDownload, icons, job, suspended }) {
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
    >
      <div className="studio parts-panel">
        {job.page === 'more' ? (
          <SeparateMore track={track} job={job} close={close} />
        ) : (
          <>
            <header className="parts-heading">
              <h2 id="parts-title" tabIndex={-1} autoFocus>Manage stems</h2>
              <button className="icon" aria-label="Close stem manager" onClick={close}>
                <Icon name="close" size={20} />
              </button>
            </header>
            <section className="parts-body" aria-label="Parts in mix">
              {!track.stems.length && <p>No separated parts yet.</p>}
              {groups.map((group) => (
                <Part
                  key={group.label}
                  group={group}
                  states={states}
                  change={change}
                  download={download}
                  added={job.added}
                  icons={icons}
                />
              ))}
            </section>
            {downloadError && (
              <p className="parts-notice" role="alert">Could not download this file. Try again.</p>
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
