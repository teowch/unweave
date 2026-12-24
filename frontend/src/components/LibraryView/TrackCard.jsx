import { useEffect, useMemo, useState } from 'react'
import Cover from '../common/Cover'
import { Wave } from '../common/Wave'
import { combined, envelope } from '../../services/wave'
import { read, clock, mixDescription } from '../../services/studio'
import { formatProjectDate, mixVolumes, outputSets } from '../../services/listening'
import { getWaveform } from '../../services/api'

export default function TrackCard({ item, recent, action }) {
  const [data, setData] = useState(null)
  const mix = useMemo(() => read('mix:' + item.id, {}), [item.id])
  useEffect(() => {
    if (!recent) return
    let cancelled = false
    const ids = mix.ids || outputSets(item.stems)[0]?.stems || []
    const gains = mixVolumes(ids, mix.states || {}, 1)
    Promise.all(ids.map((id) => getWaveform(item.id, id).catch(() => null))).then((waves) => {
      if (cancelled) return
      setData({
        values: combined(Object.fromEntries(ids.map((id, i) => [id, envelope(waves[i])])), gains),
        duration: Math.max(0, ...waves.map((w) => w?.duration || 0)),
      })
    })
    return () => {
      cancelled = true
    }
  }, [item, recent, mix])
  const duration = data?.duration || mix.duration || 0
  const position = mix.position || 0
  return (
    <button
      className={'track-card ' + (recent ? 'resume' : 'songline')}
      data-do="open"
      aria-label={'Open mix for ' + item.name}
      {...action}
    >
      <Cover song={item} />
      {recent ? (
        <span
          className="resume-detail"
          style={{ '--pos': (duration ? Math.min(1, position / duration) * 100 : 0) + '%' }}
        >
          <strong className="resume-title">{item.name}</strong>
          <span className="small">
            {[
              mix.loop && 'Loop ' + mix.loop.map(clock).join('–'),
              mixDescription(mix.ids || outputSets(item.stems)[0]?.stems || [], mix.states || {}, item.stems),
              mix.speed < 1 && mix.speed + '×',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <span className="resume-wave">
            <Wave values={data?.values} />
            <span className="cursor" />
          </span>
          <span className="resume-time tabular">
            <span>{clock(position)}</span>
            <span>{duration ? clock(duration) : '–:––'}</span>
          </span>
        </span>
      ) : (
        <span className="line-info">
          <strong>{item.name}</strong>
          <span className="small">
            {formatProjectDate(item.date)}
            {duration > 0 && ' · ' + clock(duration)}
          </span>
        </span>
      )}
    </button>
  )
}
