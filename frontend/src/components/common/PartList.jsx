import { groupParts } from '../../services/parts'
import { tone } from '../../services/studio'
import Icon from './Icon'

export function PartLabel({ label, type, size = 17, children }) {
  const instrument = type ?? (label.toLowerCase().includes('vocals') ? 'vocal' : label.toLowerCase())
  return (
    <span style={{ '--tone': tone(instrument) }}>
      <Icon name={instrument === 'vocal' ? 'Vocals' : label} size={size} />
      {label}
      {children}
    </span>
  )
}

export default function PartList({ stems, size = 17 }) {
  return (
    <span className="part-list">
      {groupParts(stems).map(({ label, type, versions }) => (
        <PartLabel key={label} label={label} type={type} size={size}>
          {versions.length > 1 && (
            <small aria-label={versions.length + ' versions'} title={versions.length + ' versions'}>
              ×{versions.length}
            </small>
          )}
        </PartLabel>
      ))}
    </span>
  )
}
