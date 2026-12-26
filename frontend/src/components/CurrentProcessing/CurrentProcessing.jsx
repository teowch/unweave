import { useState } from 'react'
import SeparationDetails from './SeparationDetails'
import { splitInfo } from '../../services/parts'
import { cancelSeparation } from '../../services/api'

export default function CurrentProcessing({ job, modules }) {
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState('')
  const percent = job.overallProgress
  const downloading = job.currentStep?.kind === 'download'
  const parts = job.steps.filter((step) => step.kind === 'module')
  const current = parts.find((step) => step.state === 'running') || parts.find((step) => step.state !== 'completed')
  const separating = current
    ? splitInfo({ id: current.id, description: 'Separating parts' }).label +
      (parts.length > 1 ? ' · Pass ' + (parts.indexOf(current) + 1) + ' of ' + parts.length : '')
    : 'Separating instruments'
  let stage = separating
  if (!job.jobId) stage = 'Preparing audio'
  else if (job.waitingForSignIn) stage = 'Sign in to YouTube, then close the temporary browser window to continue.'
  else if (downloading) stage = 'Downloading audio'
  else if (job.modelDownload) stage = 'Downloading model · ' + job.modelDownload.progress + '%'
  else if (percent >= 100) stage = 'Building mixer'
  async function cancel() {
    setStopping(true)
    try {
      await cancelSeparation(job.jobId)
    } catch (err) {
      setStopping(false)
      setError(err.userMessage)
    }
  }
  return (
    <div className="job-info">
      <span className="job-kind">{job.additional ? 'Separate more' : 'New song'}</span>
      <div className="job-title flex">
        <h3>{job.projectName}</h3>
        {job.canCancel && (
          <button className="cancel-job" disabled={stopping} onClick={cancel}>
            {stopping ? 'Stopping…' : 'Cancel'}
          </button>
        )}
      </div>
      <div className="job-estimate small">
        {stopping ? 'Stopping after the current processing step' : stage}
      </div>
      <div className="job-meter flex">
        <progress max="100" value={percent} aria-label="Separation progress" />
        <span className="tabular">{percent}%{(job.steps.length > 1 || job.modelDownload) && ' overall'}</span>
      </div>
      <SeparationDetails job={job} modules={modules} />
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
