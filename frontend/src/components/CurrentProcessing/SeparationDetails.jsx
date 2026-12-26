import Icon from '../common/Icon'
import PartList from '../common/PartList'
import { splitInfo } from '../../services/parts'

function StepMarker({ state, progress }) {
  if (state === 'running') {
    return (
      <svg className="step-ring" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <circle cx="9" cy="9" r="7.5" />
        <circle cx="9" cy="9" r="7.5" pathLength="100" strokeDasharray={progress + ' 100'} />
      </svg>
    )
  }
  return (
    <span className="step-marker" aria-hidden="true">
      {state === 'completed' && <Icon name="check" size={14} />}
      {state === 'failed' && <Icon name="close" size={14} />}
    </span>
  )
}

function Step({ step, download, single }) {
  const audio = step.kind === 'download'
  const state = step.state === 'rerunning' ? 'running' : step.state
  const progress = download?.progress ?? step.progress ?? 0
  const action = download ? 'Downloading model' : audio ? 'Downloading' : 'Separating'
  const status = {
    completed: 'Completed',
    running: action + ' · ' + progress + '%',
    failed: 'Failed',
  }[state] || 'Waiting'
  const model = !audio && step.label && step.label !== step.id ? step.label : null
  const detail = download?.filename || model?.replace(/^Roformer Model: /i, '')
  return (
    <li className="separation-step" data-state={state} aria-current={state === 'running' ? 'step' : undefined}>
      <StepMarker state={state} progress={progress} />
      <div className="step-info">
        <strong>{audio ? 'Download audio' : splitInfo(step).label}</strong>
        {detail && <span title={download?.filename || model}>{detail}</span>}
      </div>
      {single && step.outputs?.length > 0 && <PartList stems={step.outputs} size={15} />}
      <span className="step-status tabular">{status}</span>
    </li>
  )
}

export default function SeparationDetails({ job, modules = [] }) {
  const steps = job?.steps?.length ? job.steps : modules.map((id) => ({ kind: 'module', id }))
  const active = steps.find((step) => step.kind === 'module' && ['running', 'rerunning'].includes(step.state))
  return (
    <details className="separation-details">
      <summary>Details <Icon name="down" size={15} /></summary>
      {steps.length ? (
        <ol className="separation-steps" data-count={steps.length} aria-label="Separation steps">
          {steps.map((step) => (
            <Step key={step.id} step={step} single={steps.length === 1} download={step === active ? job.modelDownload : null} />
          ))}
        </ol>
      ) : (
        <p>Preparing audio…</p>
      )}
    </details>
  )
}
