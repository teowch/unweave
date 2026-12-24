import { useState } from 'react'
import { getModules } from '../../services/api'
import { SEPARATION_PRESETS, separationPreview } from '../../services/moduleSelection'
import { splitInfo } from '../../services/parts'
import { tone } from '../../services/studio'
import SettingsPage from '../SettingsView/SettingsPage'
import Icon from '../common/Icon'
import { PartLabel } from '../common/PartList'
import { Wave } from '../common/Wave'
import ModelDetails from './ModelDetails'
import './ModelsView.css'

const guidance = {
  htdemucs_6s: {
    goal: 'Separate guitar and piano',
    why: 'Each gets its own track in addition to vocals, drums, bass and Other.',
  },
  htdemucs_4s: {
    goal: 'Keep guitar and piano together',
    why: 'Guitar, piano and the remaining instruments share the Other track.',
  },
  vocal_instrumental: {
    goal: 'Separate vocals from instruments',
    why: 'Use the dedicated vocal model to hear just the voices or just the backing track.',
  },
}

const vocalDescriptions = {
  lead_backing: 'Separates the lead voice from harmonies and other backing vocals.',
  male_female: 'Groups male voices on one track and female voices on another.',
  male_female_secondary: 'Uses a different model to separate male and female voices.',
}

// Illustrative silhouettes only. The combined strips use the same shapes as
// the individual instruments, without reading or processing the user's audio.
function silhouette(points) {
  return Float32Array.from({ length: 168 }, (_, i) => {
    const x = i / 168 * (points.length - 1)
    const start = Math.floor(x)
    const height = points[start] + (points[start + 1] - points[start]) * (x - start)
    return height * (0.36 + 0.64 * Math.abs(Math.sin((i + 11) * (i + points.length) * 0.131)))
  })
}

const shapes = {
  Vocals: silhouette([0, 1, 7, 5, 9, 3, 1, 0, 1, 6, 4, 8, 6, 1, 1, 8, 9, 4, 7, 2, 0]),
  Drums: silhouette(Array.from({ length: 57 }, (_, i) => [9, 3, 1, 2, 6, 2, 1, 1][i % 8])),
  Bass: silhouette([4, 9, 3, 7, 3, 8, 4, 9, 2, 1, 7, 5, 8, 4, 9, 3, 7, 2]),
  Guitar: silhouette([8, 5, 2, 7, 4, 3, 1, 6, 8, 4, 7, 5, 9, 4, 2, 8, 2, 1, 6, 2]),
  Piano: silhouette([1, 9, 5, 3, 1, 6, 3, 2, 1, 0, 7, 5, 2, 8, 5, 4, 3, 1, 6, 4, 1]),
  Other: silhouette([3, 6, 9, 6, 3, 4, 1, 7, 8, 5, 7, 8, 5, 1]),
}
const grouped = shapes.Other.map((value, i) => value + shapes.Piano[i] + shapes.Guitar[i])
const instrumental = grouped.map((value, i) => value + shapes.Drums[i] + shapes.Bass[i])

function Track({ label, span }) {
  const type = label === 'Vocals' ? 'vocal' : label.toLowerCase()
  const values = label === 'Instrumental' ? instrumental : label === 'Other' && span > 1 ? grouped : shapes[label]
  return (
    <li className={span > 1 ? 'combined' : undefined} style={{ '--tone': tone(type), '--span': span }}>
      <span><Icon name={label} size={18} />{label}</span>
      <Wave values={values} part bars={span > 1 ? 128 : 84} />
    </li>
  )
}

function Status({ item, comparison }) {
  if (comparison?.selected?.includes(item.id)) {
    const extra = comparison.from === '/split' && item.id === 'vocal_instrumental' && comparison.selected[0] !== item.id
    return <small className="choice-state"><Icon name="check" size={14} />{extra ? 'Extra' : 'Selected'}</small>
  }
  if (comparison?.completed?.includes(item.id)) return <small className="choice-state done">Separated</small>
  return null
}

function Presets({ items, comparison }) {
  const rows = Math.max(...items.map(item => item.tracks.length))
  return (
    <section className="preset-comparison" aria-label="Mixer presets" style={{ '--count': items.length }}>
      {items.map(item => (
        <article key={item.id} aria-labelledby={'preset-' + item.id}>
          <h3>{guidance[item.id].goal}</h3>
          <p>{guidance[item.id].why}</p>
          <header>
            <h4 id={'preset-' + item.id}>{splitInfo(item).label}</h4>
            <Status item={item} comparison={comparison} />
          </header>
          <ul className="track-diagram" aria-label="Mixer tracks">
            {item.tracks.map((label, i) => (
              <Track key={label} label={label} span={i === item.tracks.length - 1 ? rows - i : 1} />
            ))}
          </ul>
        </article>
      ))}
    </section>
  )
}

function Extras({ items, modules, comparison }) {
  // The alternate duet model produces the same tracks. Keep both files in Model details.
  const duet = items.find(item => item.id === 'male_female')
  const alternate = items.find(item => item.id === 'male_female_secondary')
  const split = modules.find(item => item.id === 'vocal_instrumental')
  const shared = split && items.every(item => item.dependsOn === split.id)
  return (
    <section className="extra-comparison" aria-label="Extra parts">
      <header>
        <h3>Extra parts</h3>
        {shared && <p>These splits automatically use the vocal track from <strong>{splitInfo(split).label}</strong>.</p>}
      </header>
      {items.filter(item => !duet || item !== alternate).map(item => {
        const parent = modules.find(option => option.id === item.dependsOn)
        const hasAlternate = item === duet && alternate
        return (
          <article key={item.id} aria-labelledby={'extra-' + item.id}>
            <div>
              <header>
                <h4 id={'extra-' + item.id}>{splitInfo(item).label}</h4>
                <Status item={item} comparison={comparison} />
              </header>
              {vocalDescriptions[item.id] && <p>{vocalDescriptions[item.id]}</p>}
              {hasAlternate && (comparison?.selected?.includes(alternate.id) || comparison?.completed?.includes(alternate.id)) && (
                <p>Alternate model <Status item={alternate} comparison={comparison} /></p>
              )}
              {!shared && parent && <p>Uses {splitInfo(parent).label} first.</p>}
              {item.dependsOn && !parent && <p className="settings-warning">A required model is unavailable.</p>}
            </div>
            <ul aria-label="Extra tracks">
              {item.tracks.map(label => <li key={label}><PartLabel label={label} /></li>)}
            </ul>
          </article>
        )
      })}
    </section>
  )
}

function Catalog({ modules, comparison, details }) {
  if (!modules?.length) return <p className="settings-message" role="status">No separation models available.</p>
  const presets = SEPARATION_PRESETS.map(id => modules.find(item => item.id === id)).filter(Boolean)
  const extras = modules.filter(item => !SEPARATION_PRESETS.includes(item.id))
  if (details) return <ModelDetails modules={[...presets, ...extras]} />
  const withTracks = item => ({ ...item, tracks: separationPreview([item.id], modules).mixer })
  return (
    <div className="model-catalog">
      {presets.length > 0 && <Presets items={presets.map(withTracks)} comparison={comparison} />}
      {extras.length > 0 && <Extras items={extras.map(withTracks)} modules={modules} comparison={comparison} />}
    </div>
  )
}

export default function ModelsView({ back, onBack, comparison }) {
  const [details, setDetails] = useState(false)
  return (
    <SettingsPage
      title="Compare separations"
      back={back}
      onBack={onBack}
      load={getModules}
      subject="separation models"
      renderActions={data => data.modules?.length > 0 && (
        <div className="switch push catalog-switch" role="group" aria-label="Comparison view">
          <button aria-pressed={!details} onClick={() => setDetails(false)}>Tracks</button>
          <button aria-pressed={details} onClick={() => setDetails(true)}>Model details</button>
        </div>
      )}
    >
      {data => <Catalog modules={data.modules} comparison={comparison} details={details} />}
    </SettingsPage>
  )
}
