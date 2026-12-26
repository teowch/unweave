import Icon from '../common/Icon'
import { versionInfo } from '../../services/parts'
import './SourcePicker.css'

export default function SourcePicker({ label, versions, value, locked, onChange, added = [] }) {
  const current = versions.find(({ id }) => id === value)
  return (
    <span className="source-picker" title={versionInfo(current).label}>
      <span aria-hidden="true">{current.source}</span>
      <Icon name="down" size={14} />
      <select aria-label={label} value={value} disabled={locked} onChange={(e) => onChange(e.target.value)}>
        {versions.map((version) => {
          const { name, badge, label: optionLabel } = versionInfo(version, added.includes(version.id))
          return (
            <option key={version.id} value={version.id} aria-label={optionLabel}
              data-name={name} data-badge={badge || undefined}>
              {optionLabel}
            </option>
          )
        })}
      </select>
    </span>
  )
}
