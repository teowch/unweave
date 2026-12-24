import { useState } from 'react'
import { downloadSelectedZip, exportAudio } from '../../services/api'
import { saveBlob } from '../../services/download'
import { clock, intervalLabel } from '../../services/studio'
import { partNames } from '../../services/parts'
import Icon from '../common/Icon'

export default function SaveStemsDialog({ track, selection, change, loop, gains, pans, duration, onClose }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { kind, included, excerpt } = selection
  const labels = partNames(track.stems)
  const zip = kind === 'zip'
  const range = excerpt ? loop : null
  const parts = zip
    ? included.map((name) => ({ name }))
    : Object.entries(gains)
        .filter(([, gain]) => gain > 0)
        .map(([name, gain]) => ({ name, gain, pan: pans[name] || 0 }))
  const filename =
    track.name.replace(/[\\/:*?"<>|]/g, '_') +
    (range ? ' – Loop' : '') +
    (zip ? ' – Stems.zip' : ' – My mix.wav')
  async function download() {
    setBusy(true)
    setError('')
    try {
      const blob =
        zip && !range
          ? await downloadSelectedZip(track.id, included)
          : await exportAudio(track.id, { kind, parts, range })
      saveBlob(blob, filename)
    } catch {
      setError('Export failed. Check that the selected parts are available and try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="shelf" aria-label="Export options">
      <div className="flex">
        <h3>Export preview</h3>
        <button autoFocus className="icon push" aria-label="Close export" onClick={onClose}>
          <Icon name="close" size={20} />
        </button>
      </div>
      <div className="options" role="group" aria-label="Export type">
        <button className="option" aria-pressed={!zip} onClick={() => change({ kind: 'wav' })}>
          <i />
          <span>
            <strong>My mix · WAV</strong>
            <span className="small">One stereo file with your volume, pan, mute and solo settings.</span>
          </span>
        </button>
        <button className="option" aria-pressed={zip} onClick={() => change({ kind: 'zip' })}>
          <i />
          <span>
            <strong>Separate stems · ZIP</strong>
            <span className="small">Individual parts without mix changes.</span>
          </span>
        </button>
      </div>
      {loop && (
        <div className="export-span">
          Range
          <div className="switch">
            <button aria-pressed={!excerpt} onClick={() => change({ excerpt: false })}>
              Full song
            </button>
            <button aria-pressed={excerpt} onClick={() => change({ excerpt: true })}>
              Loop · {intervalLabel(loop)}
            </button>
          </div>
        </div>
      )}
      <div className="summary">
        <p id="uw-file">
          {filename} · {clock(range ? range[1] - range[0] : duration)} · 1×
        </p>
        <p className="small" role="status">
          {parts.length
            ? parts.map((p) => labels[p.name]).join(' · ')
            : zip
              ? 'Select at least one part.'
              : 'Your mix is silent. Unmute a part to export.'}
        </p>
        {zip && (
          <>
            <div className="checklist">
              {track.stems.map((id) => (
                <label key={id} title={id}>
                  <input
                    type="checkbox"
                    checked={included.includes(id)}
                    onChange={(e) =>
                      change({
                        included: e.target.checked ? [...included, id] : included.filter((x) => x !== id),
                      })
                    }
                  />
                  {labels[id]}
                </label>
              ))}
            </div>
            <button onClick={() => change({ included: track.stems })}>Select all</button>
            <button onClick={() => change({ included: [] })}>Clear</button>
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="foot">
        <button onClick={onClose}>Back to player</button>
        <button className="solid push" disabled={busy || !parts.length} onClick={download}>
          <Icon name="export" />
          {busy ? 'Exporting…' : zip ? 'Download ZIP' : 'Download WAV'}
        </button>
      </div>
    </section>
  )
}
