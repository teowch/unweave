import { useRef, useState } from 'react'
import Icon from '../common/Icon'
import { Wave } from '../common/Wave'
import { clamp, clock, intervalLabel } from '../../services/studio'

export function Seek({ label, player, seek }) {
  return (
    <input
      className="seek"
      type="range"
      min="0"
      max={player.duration || 1}
      step="0.01"
      aria-label={label}
      aria-valuetext={clock(player.position)}
      value={player.position}
      onChange={(e) => seek(e.target.valueAsNumber)}
    />
  )
}

function LoopRange({ duration, loop, change }) {
  const drag = useRef(null)
  const [a, b] = loop
  const min = Math.min(1, duration / 4)
  const shift = (part, value) => {
    if (part === 0) change([clamp(value, 0, b - min), b])
    if (part === 2) change([a, clamp(value, a + min, duration)])
    if (part === 1) {
      const start = clamp(value, 0, duration - (b - a))
      change([start, start + (b - a)])
    }
  }
  return (
    <div className="loopHandles" role="group" aria-label="Loop range">
      {['Loop start', 'Move loop', 'Loop end'].map((label, i) => (
        <input
          key={label}
          type="range"
          className={['edge left', 'move', 'edge right'][i]}
          aria-label={label}
          aria-valuetext={i === 1 ? intervalLabel(loop) : clock(i === 0 ? a : b)}
          min={i === 2 ? a + min : 0}
          max={[b - min, duration - (b - a), duration][i]}
          value={i === 2 ? b : a}
          step="0.05"
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.preventDefault()
            const el = e.currentTarget
            el.focus({ preventScroll: true })
            el.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, time: i === 2 ? b : a, width: el.parentElement.clientWidth }
          }}
          onPointerMove={(e) => {
            const origin = drag.current
            if (!origin || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            shift(i, origin.time + ((e.clientX - origin.x) / origin.width) * duration)
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
          onChange={(e) => {
            if (!drag.current) shift(i, e.target.valueAsNumber)
          }}
        />
      ))}
    </div>
  )
}

export default function TransportBar({
  player,
  values,
  loop,
  setLoop,
  speed,
  setSpeed,
  master,
  setMaster,
  seek,
  exporting = false,
}) {
  const [hover, setHover] = useState(null)
  const priorVolume = useRef(0.65)
  const { position, duration, playing, toggle, ready } = player
  const pct = 100 / (duration || 1)
  const minWidth = Math.min(8, duration)
  const divisions = duration >= 8 ? 8 : duration >= 4 ? 4 : duration >= 2 ? 2 : 1
  function toggleLoop() {
    if (loop) return setLoop(null)
    const start = Math.min(position, duration - minWidth)
    setLoop([start, start + minWidth])
  }
  const title = playing ? 'Pause' : 'Play'
  return (
    <section className="console" aria-label="Playback">
      <div
        className="timeline"
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse' || !duration) return
          const r = e.currentTarget.getBoundingClientRect()
          setHover(clamp((e.clientX - r.left) / r.width, 0, 1))
        }}
        onPointerLeave={() => setHover(null)}
      >
        <div className="wave overview transport-timeline">
          <Wave values={values} bars={440} />
          {loop && <div className="window" />}
          <div className="cursor timeline-playhead" />
          <Seek label="Playback position" player={player} seek={seek} />
          {loop && !exporting && <LoopRange duration={duration} loop={loop} change={setLoop} />}
        </div>
        <div className="ticks" aria-hidden="true">
          {duration > 0 &&
            Array.from({ length: divisions + 1 }, (_, i) => (
              <span key={i} style={{ '--point': (i * 100) / divisions + '%' }}>
                {clock((duration * i) / divisions)}
              </span>
            ))}
          {hover !== null ? (
            <output className="cue-time" style={{ '--cue': hover * 100 + '%' }}>
              {clock(hover * duration)}
            </output>
          ) : (
            loop && (
              <output
                className="loopLabel"
                style={{ left: 'clamp(62px,' + ((loop[0] + loop[1]) * pct) / 2 + '%,100% - 62px)' }}
              >
                {intervalLabel(loop)}
              </output>
            )
          )}
        </div>
      </div>
      <div className="transport">
        <div className="playset flex">
          <button
            className="icon"
            title="Go to start"
            aria-label="Go to start"
            disabled={!duration}
            onClick={() => seek(loop?.[0] || 0)}
          >
            <Icon name="start" size={20} />
          </button>
          <button className="play solid" title={title} aria-label={title} onClick={toggle} disabled={!ready}>
            <Icon name={playing ? 'pause' : 'play'} size={23} />
          </button>
          <button
            className="icon"
            title="Back 5 seconds"
            aria-label="Back 5 seconds"
            disabled={!duration}
            onClick={() => seek(Math.max(loop?.[0] || 0, position - 5))}
          >
            <Icon name="rewind" size={21} />
          </button>
        </div>
        <div className="counter">
          <strong>{clock(position)}</strong>
          <span>/</span>
          <span>{clock(duration)}</span>
        </div>
        {!exporting && (
          <div className="loop-tools flex">
            <button className="soft" disabled={!duration} aria-pressed={!!loop} onClick={toggleLoop}>
              <Icon name="loop" />
              Loop
            </button>
            <label
              className={'speed' + (speed === 1 ? '' : ' changed')}
              title="Playback speed · Keeps the same pitch"
            >
              <Icon name="speed" size={16} />
              <select
                value={speed}
                aria-label="Playback speed"
                onChange={(e) => setSpeed(Number(e.target.value))}
              >
                {[0.5, 0.75, 0.9, 1].map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
              <Icon name="down" size={13} />
            </label>
          </div>
        )}
        <div className="master flex">
          <button
            className="icon"
            aria-label={master ? 'Mute playback' : 'Unmute playback'}
            onClick={() => {
              if (master) priorVolume.current = master
              setMaster(master ? 0 : priorVolume.current)
            }}
          >
            <Icon name={master ? 'sound' : 'off'} />
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step=".01"
            className="gain"
            style={{ '--fill': master * 100 + '%' }}
            aria-label="Listening volume"
            value={master}
            onChange={(e) => setMaster(e.target.valueAsNumber)}
          />
        </div>
      </div>
    </section>
  )
}
