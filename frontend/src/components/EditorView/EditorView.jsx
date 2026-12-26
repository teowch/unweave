import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useProjectData } from '../../hooks/useProjectData'
import { useAdditionalSeparation } from '../../hooks/useAdditionalSeparation'
import { useAudioPlayer } from '../../hooks/useAudioPlayer'
import { downloadStem } from '../../services/api'
import { saveBlob } from '../../services/download'
import { mixVolumes, sortStems, stemInfo } from '../../services/listening'
import { mixParts, resolveMix } from '../../services/parts'
import { clamp, defaultStem, read, save, markRecent, mixDescription } from '../../services/studio'
import { PageHeader } from '../common/Header'
import Cover from '../common/Cover'
import Icon from '../common/Icon'
import { combined } from '../../services/wave'
import TransportBar from './TransportBar'
import Mixer from './Mixer'
import StemBrowser from './StemBrowser'
import SaveStemsDialog from './SaveStemsDialog'
import './ListeningWorkspace.css'

function Source({ id, url, register, loaded, onError }) {
  const ref = useCallback((el) => register(id, el), [id, register])
  return (
    <audio
      ref={ref}
      data-stem={id}
      crossOrigin="anonymous"
      preload="auto"
      src={url}
      onLoadedMetadata={(e) => loaded(id, e.currentTarget)}
      onError={() => onError('Cannot load ' + id + '. Reopen the song to retry.')}
    />
  )
}

export default function EditorView({
  track, suspended, onProjectRefresh, onConsistencyIssue, prefs, queue,
}) {
  const { audioUrls, peaks, failed } = useProjectData(track, onConsistencyIssue)
  const [initial] = useState(() => resolveMix(track.stems, read('mix:' + track.id, {})))
  const [available, setAvailable] = useState(track.stems)
  const [selected, setIds] = useState(initial.ids)
  const [controls, setMix] = useState(initial.states)
  const [lastSources, setLastSources] = useState(initial.lastSources || {})
  const [undo, setUndo] = useState(null)
  // Resolve a refreshed catalog before any audio or UI hook reads its IDs.
  const { ids, states: mix } = available === track.stems
    ? { ids: selected, states: controls }
    : resolveMix(track.stems, { ids: selected, states: controls, lastSources })
  if (available !== track.stems) {
    setAvailable(track.stems)
    if (ids.length !== selected.length || ids.some((id, i) => id !== selected[i])) {
      setIds(ids)
      setMix(mix)
      setUndo(null)
    }
  }
  const groups = useMemo(() => mixParts(track.stems, ids, lastSources), [track.stems, ids, lastSources])
  const [loop, setLoop] = useState(initial.loop || null)
  const [speed, setSpeed] = useState(initial.speed || 1)
  const [master, setMaster] = useState(() => read('monitor', 0.5))
  const [comparing, compare] = useState(false)
  const [selection, setSelection] = useState(null)
  const [expanded, setExpanded] = useState(false)
  const job = useAdditionalSeparation({ track, queue, onProjectRefresh })
  const saved = useRef(null)
  const exportButton = useRef()
  const returnPoint = useRef(0)
  const zip = selection?.kind === 'zip'
  const inputs = comparing ? [track.original] : zip ? selection.included : ids
  const displayedLoop = selection && !selection.excerpt ? null : loop
  const states = useMemo(
    () => Object.fromEntries(track.stems.map((id) => [id, { ...defaultStem, ...mix[id] }])),
    [track.stems, mix],
  )
  const pans = useMemo(
    () => (zip ? {} : Object.fromEntries(ids.map((id) => [id, states[id].pan]))),
    [ids, states, zip],
  )
  const levels = useMemo(
    () =>
      zip
        ? Object.fromEntries(selection.included.map((id) => [id, 1]))
        : mixVolumes(ids, states, 1, track.original, comparing),
    [zip, selection, ids, states, track.original, comparing],
  )
  const values = useMemo(() => combined(peaks, levels), [peaks, levels])
  const player = useAudioPlayer({
    suspended,
    initial: initial.position || 0,
    inputs,
    pans,
    levels: Object.fromEntries(Object.entries(levels).map(([id, v]) => [id, v * master])),
    loop: displayedLoop,
    speed: selection ? 1 : speed,
    onPosition: (t) => {
      if (!selection && saved.current) saved.current.position = t
    },
  })
  const { position, duration, pause, seek } = player

  useLayoutEffect(() => {
    if (!selection)
      saved.current = { ids, states: mix, lastSources, loop, speed, position, duration: duration || initial.duration }
  })
  useEffect(() => {
    markRecent(track.id)
    const persist = () => {
      if (saved.current) save('mix:' + track.id, saved.current)
    }
    window.addEventListener('pagehide', persist)
    const timer = setInterval(persist, 3000)
    return () => {
      persist()
      clearInterval(timer)
      window.removeEventListener('pagehide', persist)
    }
  }, [track.id])
  useEffect(() => {
    save('monitor', master)
  }, [master])

  function seekWithin(time) {
    if (displayedLoop && (time < displayedLoop[0] || time >= displayedLoop[1])) {
      if (selection) return seek(clamp(time, displayedLoop[0], displayedLoop[1] - 0.01))
      setLoop(null)
    }
    seek(time)
  }
  function changeLoop(range) {
    setLoop(range)
    if (range && (position < range[0] || position >= range[1])) seek(range[0])
  }
  function update(id, key, value) {
    setUndo(null)
    const changes = { [key]: value }
    if (key === 'muted' && value) changes.solo = false
    if (key === 'solo' && value) changes.muted = false
    setMix((old) => ({ ...old, [id]: { ...old[id], ...changes } }))
  }
  function reset() {
    if (undo) {
      setMix(undo)
      setUndo(null)
      return
    }
    setUndo(mix)
    setMix({
      ...mix,
      ...Object.fromEntries(ids.map((id) => [id, { ...defaultStem, locked: states[id].locked }])),
    })
  }
  function changePart(from, to) {
    if (from && states[from].locked) return
    const next = ids.filter((id) => id !== from)
    if (to && !next.includes(to)) next.push(to)
    if (!next.length) pause()
    const source = to || from
    // A single available version isn't a deliberate choice between sources.
    if (groups.some(({ versions }) => versions.length > 1 && versions.some(({ id }) => id === source))) {
      setLastSources((old) => ({ ...old, [stemInfo(source).label]: source }))
    }
    if (from && to) {
      // Switching versions replaces the source under the existing controls.
      setMix((old) => ({ ...old, [to]: states[from] }))
    }
    setIds(sortStems(next))
    setUndo(null)
  }
  async function download(id) {
    try {
      saveBlob(await downloadStem(track.id, id), id)
      return true
    } catch {
      if (!job.page) player.setError('Could not download this stem. Try again.')
      return false
    }
  }
  function startExport() {
    pause()
    compare(false)
    returnPoint.current = position
    setSelection({ kind: 'wav', included: ids, excerpt: !!loop })
    seek(loop?.[0] || 0)
  }
  function changeSelection(options) {
    pause()
    const next = { ...selection, ...options }
    setSelection(next)
    seek(next.excerpt ? loop[0] : 0)
  }
  function closeExport() {
    pause()
    setSelection(null)
    seek(returnPoint.current)
    requestAnimationFrame(() => exportButton.current?.focus())
  }
  const caption = selection
    ? zip
      ? 'Separate stems'
      : 'My mix'
    : comparing
      ? 'Original audio'
      : mixDescription(ids, states, track.stems)
  const percent = (t) => (100 * t) / (duration || 1) + '%'
  return (
    <>
      <div
        className={'studio workspace' + (prefs.pan === 'Slider' ? ' slider-pan' : '')}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && selection) closeExport()
          if (e.code === 'Space' && e.target.type === 'range') {
            e.preventDefault()
            if (!e.repeat) player.toggle()
          }
        }}
        style={{
          '--pos': percent(position),
          '--a': percent(displayedLoop?.[0] || 0),
          '--b': percent(displayedLoop?.[1] || 0),
        }}
      >
        <PageHeader song back="Songs">
          <div className="song flex">
            <Cover song={track} />
            <div>
              <h2 id="uw-title">
                {track.name.length > 24 ? (
                  <button
                    title={track.name}
                    aria-expanded={expanded}
                    onClick={() => setExpanded(!expanded)}
                    onBlur={() => setExpanded(false)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && expanded) {
                        event.stopPropagation()
                        setExpanded(false)
                      }
                    }}
                  >
                    {track.name}
                  </button>
                ) : (
                  track.name
                )}
              </h2>
              {selection || comparing ? (
                <div className="small">{caption}</div>
              ) : (
                <button
                  className="small mix-summary"
                  aria-haspopup="dialog"
                  aria-label={'Manage stems · ' + caption + (job.added.length ? ' · New' : '')}
                  title="Manage stems and download files"
                  onClick={() => job.setPage('mix')}
                >
                  <span>{caption}</span>
                  {job.added.length > 0 && <span className="parts-status">New</span>}
                  <Icon name="down" size={14} />
                </button>
              )}
            </div>
          </div>
          {!selection && (
            <>
              <div className="switch" role="group" aria-label="Listen to">
                <button aria-pressed={!comparing} onClick={() => compare(false)}>
                  My mix
                </button>
                <button
                  aria-pressed={comparing}
                  disabled={!track.original}
                  title={track.original ? 'Compare original' : 'Original unavailable'}
                  onClick={() => compare(true)}
                >
                  Original
                </button>
              </div>
              <button
                className="soft export"
                ref={exportButton}
                onClick={startExport}
                disabled={!track.stems.length || !duration}
              >
                <Icon name="export" />
                <span>Export</span>
              </button>
            </>
          )}
        </PageHeader>
        <div hidden>
          {Object.entries(audioUrls).map(([id, url]) => (
            <Source
              key={id}
              id={id}
              url={url}
              register={player.register}
              loaded={player.loaded}
              onError={player.setError}
            />
          ))}
        </div>
        <TransportBar
          player={player}
          values={values}
          speed={speed}
          setSpeed={setSpeed}
          seek={seekWithin}
          setLoop={changeLoop}
          loop={displayedLoop}
          master={master}
          setMaster={setMaster}
          exporting={!!selection}
        />
        {(player.error || failed.length > 0) && (
          <p role="alert" className="error">
            {player.error || 'Could not load ' + failed.join(', ') + '. Reopen the song to retry.'}
          </p>
        )}
        {selection ? (
          <SaveStemsDialog
            track={track}
            selection={selection}
            change={changeSelection}
            loop={loop}
            gains={mixVolumes(ids, states, 1)}
            pans={pans}
            duration={duration}
            onClose={closeExport}
          />
        ) : (
          <Mixer
            ids={ids}
            states={states}
            levels={levels}
            update={update}
            peaks={peaks}
            player={player}
            prefs={prefs}
            comparing={comparing}
            onReturn={() => compare(false)}
            reset={reset}
            undo={!!undo}
            clearSolo={() => ids.forEach((id) => update(id, 'solo', false))}
            openSeparation={() => job.setPage('more')}
            separationLabel={job.actionLabel}
            changePart={changePart}
            groups={groups}
            download={download}
            seek={seekWithin}
            loop={loop}
          />
        )}
      </div>
      {job.page && (
        <StemBrowser
          suspended={suspended}
          track={track}
          groups={groups}
          ids={ids}
          states={states}
          icons={prefs.icons}
          change={changePart}
          onDownload={download}
          job={job}
        />
      )}
    </>
  )
}
