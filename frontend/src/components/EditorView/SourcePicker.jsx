import SelectDisplay from '../common/SelectDisplay'
import { versionInfo } from '../../services/parts'
import './SourcePicker.css'

const richOptions = globalThis.CSS?.supports('appearance', 'base-select')

export default function SourcePicker({ label, versions, value, locked, onChange, added = [] }) {
  const current = versionInfo(versions.find(({ id }) => id === value), false, versions)
  return (
    <SelectDisplay className="source-picker" title={current.label} display={current.shortName}
      aria-label={label} value={value} disabled={locked} onChange={(e) => onChange(e.target.value)}>
      {versions.map((version) => {
        const { name, badge, detail, label: optionLabel } = versionInfo(version, added.includes(version.id), versions)
        return (
          <option key={version.id} value={version.id} aria-label={optionLabel}
            aria-description={detail} data-detail={detail} data-badge={badge || undefined}>
            {richOptions ? name : optionLabel}
          </option>
        )
      })}
    </SelectDisplay>
  )
}
