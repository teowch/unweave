import Icon from '../common/Icon'
import { clock, tone } from '../../services/studio'
import { versionInfo } from '../../services/parts'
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
  openSeparation,
  separationLabel,
  changePart,
  groups,
  download,
  seek,
  loop,
}) {
  const unused = groups.filter(({ active }) => !active)
  const rows = ids.map((id) => groups.find(({ active }) => active?.id === id))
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
        {unused.length > 0 && !comparing && (
          <div className="unused-parts flex" role="group" aria-label="Add to mix">
            <span>Add to mix</span>
            <div className="unused-instruments">
              {unused.map(({ label, type, versions, preferred }) => (
                <button
                  key={preferred.id}
                  style={{ '--tone': tone(type) }}
                  onClick={() => changePart(null, preferred.id)}
                  aria-label={'Add ' + label + ' to mix'}
                  title={'Add ' + label + (versions.length > 1 ? ' · ' + versionInfo(preferred, false, versions).label : '')}
                >
                  {prefs.icons && <Icon name={type === 'vocal' ? 'Vocals' : label} size={16} />}
                  {label}
                  <Icon name="add" size={14} />
                </button>
              ))}
              {!rows.length && (
                <p className="mix-hint" role="status">
                  <Icon name="pointUp" size={22} />
                  Select stems above to start mixing.
                </p>
              )}
            </div>
          </div>
        )}
        {rows.length > 0 && (
          <button className={'reset-mix' + (undo ? ' undo' : '')} disabled={clean && !undo} onClick={reset}>
            <Icon size={15} name={undo ? 'undo' : 'restart'} />
            {undo ? 'Undo reset' : 'Reset mix'}
          </button>
        )}
        {separationLabel && (
          <button className="separate-more" aria-haspopup="dialog" onClick={openSeparation}>
            <Icon name="separate" size={15} />
            {separationLabel}
          </button>
        )}
      </div>
      {rows.length > 0 && (
        <>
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
            {rows.map(({ active: { id }, versions }) => (
              <StemRow
                key={versions[0].id}
                stem={id}
                state={states[id]}
                values={peaks[id]}
                quiet={!levels[id]}
                player={player}
                update={(key, value) => update(id, key, value)}
                prefs={prefs}
                versions={versions}
                changePart={changePart}
                download={download}
                seek={seek}
                loop={loop}
              />
            ))}
          </div>
        </>
      )}
      {!groups.length && !comparing && <p className="empty-parts" role="status">No stems available yet.</p>}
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
