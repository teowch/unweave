import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Cover from '../common/Cover'
import Icon from '../common/Icon'
import PartList from '../common/PartList'
import { splitInfo } from '../../services/parts'
import { cancelSeparation } from '../../services/api'

function Progress({ job }) {
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState('')
  const percent = job.overallProgress
  const downloading = job.currentStep?.kind === 'download'
  const parts = job.steps.filter((step) => step.kind === 'module')
  const current = parts.find((step) => step.state === 'running') || parts.find((step) => step.state !== 'completed')
  const separating = parts.length > 1 && current
    ? splitInfo({ id: current.id, description: 'Separating parts' }).label +
      ' · Pass ' + (parts.indexOf(current) + 1) + ' of ' + parts.length
    : 'Separating instruments'
  const stage = !job.jobId || downloading ? 0 : percent >= 100 ? 2 : 1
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
      <div className="job-title flex">
        <h3>{job.projectName}</h3>
        {job.canCancel && (
          <button className="cancel-job" disabled={stopping} onClick={cancel}>
            {stopping ? 'Stopping…' : 'Cancel'}
          </button>
        )}
      </div>
      <div className="job-estimate small">
        {stopping
          ? 'Stopping after the current processing step'
          : downloading
            ? 'Downloading audio'
            : stage === 0
              ? 'Preparing audio'
              : stage === 2
                ? 'Building mixer'
                : separating}
      </div>
      <div className="job-meter flex">
        <progress max="100" value={percent} aria-label="Separation progress" />
        <span className="tabular">{percent}%</span>
      </div>
      <ol className="job-steps">
        {['Prepare audio', 'Separate parts', 'Build mixer'].map((label, i) => (
          <li key={label} className={i < stage ? 'past' : ''} aria-current={i === stage ? 'step' : undefined}>
            <i>{i < stage ? <Icon name="check" size={12} /> : i + 1}</i>
            {label}
          </li>
        ))}
      </ol>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

export default function CurrentProcessing({ queue, song, handlers }) {
  const navigate = useNavigate()
  const { status: job, items, change } = queue
  let pending = 0
  return (
    <>
      {job && (
        <section aria-label="Separation" className={'job' + (job.isFinished ? ' finished' : '')}>
          <Cover song={song || { id: job.projectId, name: job.projectName, original: job.original }} />
          {job.isFinished ? (
            <>
              <div className="job-info">
                <div className="job-title flex">
                  <h3>{song?.name || job.projectName}</h3>
                </div>
                <div className="job-result flex">
                  <Icon name="check" />
                  Ready to mix
                </div>
                {song && <PartList stems={song.stems} />}
              </div>
              <button
                className="solid"
                data-do="openReady"
                {...handlers(song || { id: job.projectId, name: job.projectName }, () =>
                  navigate('/library/' + job.projectId),
                )}
              >
                <Icon name="separate" /> Open mix
              </button>
            </>
          ) : (
            <Progress job={job} key={job.jobId} />
          )}
        </section>
      )}
      {items.map((item) => {
        const waiting = item.state === 'waiting'
        if (waiting) pending++
        return (
          <div className="queue-entry" key={item.id}>
            <Cover song={item} />
            <div>
              <strong>{item.name || item.url}</strong>
              <span className="small" role={waiting ? 'status' : 'alert'}>
                {waiting ? (pending === 1 ? 'Next in queue' : pending + ' in queue') : item.error}
              </span>
            </div>
            <div className="queue-actions">
              {!waiting && (
                <button className="soft" onClick={() => change(item.id, { state: 'waiting' })}>
                  Retry
                </button>
              )}
              <button className="quiet-action" onClick={() => change(item.id, null)}>
                {waiting ? 'Cancel' : 'Dismiss'}
              </button>
            </div>
          </div>
        )
      })}
    </>
  )
}
