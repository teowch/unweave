import { resolveModules } from '../../services/moduleSelection'
import { splitInfo } from '../../services/parts'

export default function SeparationChoices({ modules, extras, requested, onChange, completed = [] }) {
  const plan = resolveModules(requested, modules, completed) || []

  function toggle(id) {
    onChange(requested.includes(id) ? requested.filter((value) => value !== id) : [...requested, id])
  }

  return (extras ?? modules).map((item) => {
    const info = splitInfo(item)
    const instrumental = extras && item.id === 'vocal_instrumental'
    const label = instrumental ? 'Instrumental' : info.label
    const dependents = modules.filter((option) => option.dependsOn === item.id && plan.includes(option.id))
    const required = dependents.length > 0
    const possible = resolveModules([item.id], modules, completed)
    let hint = info.detail
    if (!possible) hint = 'A required separation is unavailable.'
    else if (required && instrumental) hint = 'Included with vocal splits'
    else if (required) {
      hint = dependents.length === 1
        ? 'Required for ' + splitInfo(dependents[0]).label.toLowerCase() + '.'
        : 'Required by ' + dependents.length + ' selected options.'
    }
    return (
      <label className="split-choice" key={item.id} title={[hint, item.model].filter(Boolean).join(' · ')}>
        <input
          type="checkbox"
          aria-label={label}
          aria-describedby={'split-detail-' + item.id}
          checked={plan.includes(item.id)}
          disabled={required || !possible}
          onChange={() => toggle(item.id)}
        />
        <span>
          <strong>{label}</strong>
          <small className={required || !possible ? 'split-reason' : undefined} id={'split-detail-' + item.id}>{hint}</small>
        </span>
      </label>
    )
  })
}
