import { tone } from '../../services/studio'
import Icon from '../common/Icon'
import { Wave } from '../common/Wave'
import './MixerPreview.css'

// Decorative shapes only. This illustration never mounts a player or reads a song.
const tracks = [
  { label: 'Vocals', type: 'vocal', pan: -0.28 },
  { label: 'Guitar', type: 'guitar', pan: 0.45 },
  { label: 'Bass', type: 'bass', pan: 0 },
  { label: 'Drums', type: 'drums', pan: -0.12 },
].map((track, i) => ({
  ...track,
  peaks: Float32Array.from({ length: 164 }, (_, k) =>
    (0.54 + 0.43 * Math.sin(k * (0.09 + i * 0.026) + i)) *
    (0.4 + 0.6 * Math.abs(Math.cos(k * k * 0.075 + i))),
  ),
}))
const overview = tracks[0].peaks.map((_, i) => tracks.reduce((sum, track) => sum + track.peaks[i], 0))

function PanGlyph({ dial, pan }) {
  return (
    <svg className="sample-pan" viewBox="0 0 48 22" fill="none" strokeWidth="2" strokeLinecap="round">
      {dial ? (
        <>
          <path d="M18 17a8.5 8.5 0 1 1 12 0" stroke="var(--wave)" />
          <path d="M24 11V5" transform={`rotate(${pan * 135} 24 11)`} stroke="var(--ac)" />
        </>
      ) : (
        <>
          <path d="M4 11h40M24 9v4" stroke="var(--wave)" />
          <path d="M24 7v8" transform={`translate(${pan * 20} 0)`} stroke="var(--ac)" strokeWidth="3" />
        </>
      )}
    </svg>
  )
}

export default function MixerPreview({ prefs }) {
  return (
    <figure className="settings-frame mixer-preview">
      <figcaption>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        Mixer preview
      </figcaption>
      <div className="sample-mix" aria-hidden="true">
        <div className="sample-overview">
          <Wave values={overview} bars={164} />
        </div>
        {tracks.map(({ label, type, pan, peaks }) => (
          <div key={type} className="sample-track" style={{ '--tone': tone(type) }}>
            <span>
              {prefs.icons && <Icon name={label} size={16} />}
              {label}
            </span>
            <PanGlyph dial={prefs.pan === 'Dial'} pan={pan} />
            <Wave values={peaks} part bars={98} />
          </div>
        ))}
      </div>
    </figure>
  )
}
