import { useRef } from 'react'
import { useContextMenu } from '../ContextMenu/useContextMenu'
import { LockIcon } from '../common/Icons'
import Icon from '../common/Icon'
import { Wave } from '../common/Wave'
import { Seek } from './TransportBar'
import { stemInfo } from '../../services/listening'
import { clamp, tone } from '../../services/studio'

function Pan({ label, state, update, dial }) {
  const drag = useRef(null)
  const amount = Math.round(state.pan * 100)
  const angle = state.pan * 135
  const rad = (angle * Math.PI) / 180
  const value = amount ? (amount < 0 ? 'L' : 'R') + Math.abs(amount) : 'C'
  return (
    <div className="pan">
      <span className="mobile-label">Pan</span>
      <div className={'wheel' + (amount ? ' away' : '')}>
        <svg viewBox="0 0 32 32" aria-hidden="true" fill="none" strokeLinecap="round">
          <path d="M6.8 25.2A13 13 0 1 1 25.2 25.2" stroke="var(--rail)" strokeWidth="2.5" />
          <path
            d={`M16 3 A13 13 0 0 ${angle > 0 ? 1 : 0} ${16 + Math.sin(rad) * 13} ${16 - Math.cos(rad) * 13}`}
            stroke="var(--ac)"
            strokeWidth="2.5"
          />
          <circle cx="16" cy="16" r="9.2" fill="var(--top)" stroke="var(--rail)" strokeWidth="1.2" />
          <path transform={'rotate(' + angle + ' 16 16)'} d="M16 8v6" stroke="currentColor" strokeWidth="2.2" />
        </svg>
        <input
          type="range"
          className="gain"
          min="-1"
          max="1"
          step=".01"
          value={state.pan}
          disabled={state.locked}
          aria-label={label + ' pan'}
          aria-valuetext={amount ? value : 'Center'}
          title="Drag to pan · Double-click to center"
          onChange={(e) => {
            if (!drag.current) update('pan', e.target.valueAsNumber)
          }}
          onDoubleClick={() => update('pan', 0)}
          onPointerDown={(e) => {
            if (!dial || e.button !== 0) return
            e.preventDefault()
            e.currentTarget.focus({ preventScroll: true })
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, amount }
          }}
          onPointerMove={(e) => {
            const from = drag.current
            if (!from || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            const dx = e.clientX - from.x,
              dy = from.y - e.clientY
            const n = clamp(Math.round(from.amount + 1.5 * (Math.abs(dx) > Math.abs(dy) ? dx : dy)), -100, 100)
            update('pan', Math.abs(n) < 4 ? 0 : n / 100)
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
        />
      </div>
      <button
        className="center"
        onClick={() => update('pan', 0)}
        disabled={!amount || state.locked}
        aria-label={'Center ' + label + ' pan'}
        title="Center pan"
      >
        <Icon name="restart" size={13} />
        {value}
      </button>
    </div>
  )
}

export default function StemRow({
  stem,
  state,
  values,
  update,
  player,
  seek,
  loop,
  prefs,
  quiet,
  remove,
  download,
}) {
  const { openMenu } = useContextMenu()
  const { label, type } = stemInfo(stem)
  const menu = (x, y) =>
    openMenu(x, y, [
      { label: state.locked ? 'Unlock' : 'Lock', onClick: () => update('locked', !state.locked) },
      { label: 'Download stem', onClick: () => download(stem) },
      { label: 'Remove from mix', disabled: state.locked, onClick: () => remove(stem) },
    ])
  const mute = state.muted ? 'Unmute' : 'Mute'
  return (
    <div
      className={'part stem-row' + (quiet ? ' quiet' : '') + (state.solo ? ' soloed' : '')}
      data-stem={stem}
      style={{ '--tone': tone(type) }}
      onContextMenu={(e) => {
        e.preventDefault()
        menu(e.clientX, e.clientY)
      }}
    >
      <button
        className="pname flex"
        title={stem}
        aria-label={label + ' options'}
        aria-haspopup="menu"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          menu(box.left, box.bottom)
        }}
      >
        {prefs.icons && (
          <span className="glyph">
            <Icon name={type === 'vocal' ? 'Vocals' : label} size={20} label={label + ' instrument'} />
          </span>
        )}
        <span>{label}</span>
        {state.locked && <LockIcon size={13} />}
      </button>
      <div className="ms">
        <button
          className="mute"
          title={mute}
          aria-label={mute + ' ' + label}
          aria-pressed={state.muted}
          disabled={state.locked}
          onClick={() => update('muted', !state.muted)}
        >
          <Icon name={state.muted ? 'off' : 'sound'} />
          <span className="mobile-label">{mute}</span>
        </button>
        <button
          className="solo"
          title="Solo"
          aria-label={'Solo ' + label}
          aria-pressed={state.solo}
          disabled={state.locked}
          onClick={() => update('solo', !state.solo)}
        >
          <Icon name="phones" />
          <span className="mobile-label">Solo</span>
        </button>
      </div>
      <label className="fader">
        <span className="mobile-label">Volume</span>
        <input
          type="range"
          className="gain"
          min="0"
          max="1"
          step=".01"
          value={state.vol}
          disabled={state.locked}
          style={{ '--fill': state.vol * 100 + '%' }}
          aria-label={label + ' volume'}
          onChange={(e) => update('vol', e.target.valueAsNumber)}
        />
        <output>{Math.round(state.vol * 100)}%</output>
      </label>
      <Pan label={label} dial={prefs.pan === 'Dial'} state={state} update={update} />
      <div className="wave track waveform-wrapper">
        <Wave values={values} part bars={215} />
        {loop && <div className="window" />}
        <div className="cursor row-playhead" />
        <Seek label={'Seek on ' + label + ' waveform'} player={player} seek={seek} />
      </div>
    </div>
  )
}
