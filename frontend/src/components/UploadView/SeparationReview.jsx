import { useState } from 'react'
import { IMPORT_EXTRAS, SEPARATION_PRESETS, choosePreset, resolveModules, separationPreview } from '../../services/moduleSelection'
import { splitInfo } from '../../services/parts'
import { PartLabel } from '../common/PartList'
import Icon from '../common/Icon'
import CompareSeparations from '../common/CompareSeparations'
import SeparationChoices from '../common/SeparationChoices'
import '../EditorView/Parts.css'

export default function SeparationReview({ modules, selection, plan, onChange }) {
  const [expanded, setExpanded] = useState(false)
  const [preset] = selection
  const { mixer, extras, count } = separationPreview(plan, modules)
  const options = IMPORT_EXTRAS.filter((id) => id !== preset)
    .map((id) => modules.find((item) => item.id === id)).filter(Boolean)

  return (
    <section className="separation-review" aria-label="Separation">
      <div className="preview-heading flex">
        <h3>In the mixer</h3>
        <span className="small" role="status">
          {plan.length > 1 && plan.length + ' separations · ' + count + ' files'}
        </span>
        <CompareSeparations selected={selection} />
      </div>
      <div className="separation-panel">
        <div className="switch" role="group" aria-label="Mixer preset">
          {SEPARATION_PRESETS.map((id) => (
            <button
              key={id}
              type="button"
              disabled={!resolveModules([id], modules)}
              aria-pressed={preset === id}
              onClick={() => onChange(choosePreset(selection, id))}
            >
              {splitInfo({ id }).label}
            </button>
          ))}
        </div>
        {plan.length ? (
          <div className="part-list" aria-label="Mixer preview" aria-live="polite" aria-atomic="true">
            {mixer.map((label) => <PartLabel key={label} label={label} size={22} />)}
          </div>
        ) : (
          <p className="unavailable" role="alert">The six-part option is unavailable. Choose another separation.</p>
        )}
        {preset && options.length > 0 && (
          <>
            <div className="extras-header flex">
              <button
                type="button"
                className="extras-trigger"
                aria-expanded={expanded}
                aria-controls="extra-choices"
                onClick={() => setExpanded(!expanded)}
              >
                <Icon name="right" size={16} />
                Extra parts
              </button>
              {selection.length > 1 && (
                <button type="button" className="clear-extras" onClick={() => onChange([preset])}>
                  Clear extras
                </button>
              )}
            </div>
            <div className="extra-choices" id="extra-choices" role="group" aria-label="Extra parts" hidden={!expanded}>
              <SeparationChoices modules={modules} extras={options} requested={selection} onChange={onChange} />
            </div>
          </>
        )}
      </div>
      <div aria-live="polite" aria-atomic="true">
        {extras.length > 0 && (
          <div className="extra-outputs">
            <h3>Also available in the mixer</h3>
            <div>
              {extras.map(({ label, alternate, versions }) => (
                <span key={label}>
                  {label}
                  {versions > 1 ? ' (' + versions + ' versions)' : alternate ? ' (alternate)' : ''}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
