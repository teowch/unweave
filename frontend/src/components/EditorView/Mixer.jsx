import Icon from '../common/Icon'
import { clock } from '../../services/studio'
import StemRow from './StemRow'

export default function Mixer({
  ids,
  states,
  levels,
  update,
  peaks,
  player,
  prefs,
  comparing,
  onReturn,
  reset,
  undo,
  clearSolo,
  openBrowser,
  partsStatus,
  remove,
  download,
  seek,
  loop,
}) {
  const solo = ids.filter((id) => states[id].solo).length
  const divisions = player.duration >= 4 ? 4 : player.duration >= 2 ? 2 : 1
  const clean = ids.every((id) => {
    const s = states[id]
    return s.vol === 1 && !s.muted && !s.solo && !s.pan
  })
  const tip = (
    <>
      <span className="mouse-tip">Double-click to center</span>
      <span className="touch-tip">Tap value to center</span>
    </>
  )
  return (
    <section className={'mixer' + (comparing ? ' compare' : '')} aria-label="Instrument mixer">
      <div className="mixer-bar flex" inert={comparing}>
        <h3>Mixer</h3>
        {!!solo && (
          <div className="mix-state flex">
            <button onClick={clearSolo}>Clear solo{solo > 1 ? 's' : ''}</button>
          </div>
        )}
        <button className={'reset-mix' + (undo ? ' undo' : '')} disabled={clean && !undo} onClick={reset}>
          <Icon size={15} name={undo ? 'undo' : 'restart'} />
          {undo ? 'Undo reset' : 'Reset mix'}
        </button>
        <button
          className="browser-toggle"
          title="Choose parts or separate more"
          aria-haspopup="dialog"
          onClick={openBrowser}
        >
          <Icon name="controls" size={15} />
          Parts{partsStatus && <span className="parts-status">{partsStatus}</span>}
        </button>
      </div>
      <div className="mixhead" inert={comparing}>
        <h3>Instrument</h3>
        <div className="ms">
          <span>Mute</span>
          <span>Solo</span>
        </div>
        <span>Volume</span>
        <span className="pan-heading">
          Pan<span className="pan-tip">{tip}</span>
        </span>
        <div className="ruler" aria-hidden="true">
          {player.duration > 0 &&
            Array.from({ length: divisions + 1 }, (_, i) => (
              <span key={i} style={{ '--point': (i * 100) / divisions + '%' }}>
                {clock((player.duration * i) / divisions)}
              </span>
            ))}
        </div>
      </div>
      <div className="compact-tip">
        <span className="mouse-tip">Double-click a pan control to center it</span>
        <span className="touch-tip">Tap a pan value to center it</span>
      </div>
      <div className="parts" inert={comparing}>
        {!ids.length && (
          <button className="soft" onClick={openBrowser}>
            Choose parts to mix
          </button>
        )}
        {ids.map((id) => (
          <StemRow
            key={id}
            stem={id}
            state={states[id]}
            values={peaks[id]}
            quiet={!levels[id]}
            player={player}
            update={(key, value) => update(id, key, value)}
            prefs={prefs}
            remove={remove}
            download={download}
            seek={seek}
            loop={loop}
          />
        ))}
      </div>
      {comparing && (
        <button className="return-mix" onClick={onReturn}>
          <span className="original-title">Original song</span>
          <span className="original-text">Your mix settings are unchanged.</span>
          <span className="back-button">
            <Icon name="controls" />
            Back to my mix
          </span>
        </button>
      )}
    </section>
  )
}
