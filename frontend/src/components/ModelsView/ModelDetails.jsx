import { splitInfo } from '../../services/parts'

const format = value => Number.isFinite(value) ? value.toFixed(2) : '—'

function ModelRows({ item, parent }) {
  const scores = Object.entries(item.scores || {}).filter(([, values]) =>
    Number.isFinite(values?.SDR) || Number.isFinite(values?.SIR),
  )
  const model = (
    <th scope="rowgroup" rowSpan={scores.length || 1}>
      <div>{splitInfo(item).label}</div>
      {item.model && <code>{item.model}</code>}
      {item.id === 'male_female_secondary' && <p>Available in Separate more.</p>}
      {parent && <p>Uses {splitInfo(parent).label} first.</p>}
      {item.dependsOn && !parent && <p className="settings-warning">A required model is unavailable.</p>}
    </th>
  )
  return (
    <tbody>
      {scores.length ? scores.map(([channel, values], index) => (
        <tr key={channel}>
          {index === 0 && model}
          <th scope="row">{channel}</th>
          <td>{format(values.SDR)}</td>
          <td>{format(values.SIR)}</td>
        </tr>
      )) : (
        <tr>{model}<td colSpan={3}>No scores reported</td></tr>
      )}
    </tbody>
  )
}

export default function ModelDetails({ modules }) {
  return (
    <section className="model-details" aria-label="Model details">
      <p>Unweave downloads each model on first use.</p>
      <table aria-label="Model scores">
        <thead>
          <tr>
            <th scope="col">Separation and model file</th>
            <th scope="col">Model channel</th>
            <th scope="col"><abbr title="Signal-to-distortion ratio">SDR</abbr></th>
            <th scope="col"><abbr title="Signal-to-interference ratio">SIR</abbr></th>
          </tr>
        </thead>
        {modules.map(item => (
          <ModelRows key={item.id} item={item} parent={modules.find(option => option.id === item.dependsOn)} />
        ))}
      </table>
    </section>
  )
}
