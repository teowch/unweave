import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import SeparationDetails from '../CurrentProcessing/SeparationDetails'
import { getModules } from '../../services/api'
import { resolveModules } from '../../services/moduleSelection'
import SeparationChoices from '../common/SeparationChoices'
import CompareSeparations from '../common/CompareSeparations'
import Icon from '../common/Icon'

export default function SeparateMore({ track, job, close }) {
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState(null)
  const [retry, setRetry] = useState(0)
  const [choices, setChoices] = useState([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let ignore = false
    getModules()
      .then(({ modules }) => {
        if (ignore) return
        if (modules?.length) setCatalog(modules)
        else setFailed(true)
      })
      .catch(() => {
        if (!ignore) setFailed(true)
      })
    return () => { ignore = true }
  }, [retry])

  const modules = (catalog || []).filter((item) => track.available_modules.includes(item.id))
  const completed = track.executed_modules
  const requested = choices.filter((id) => track.available_modules.includes(id))
  const plan = resolveModules(requested, modules, completed) || []
  const ready = track.original && plan.length > 0
  return (
    <>
      <header className="parts-heading">
        <h2 id="parts-title" tabIndex={-1} autoFocus>Separate more</h2>
        {!job.busy && track.original && modules.length > 0 && (
          <CompareSeparations selected={requested} completed={completed} />
        )}
        <button className="icon" aria-label="Close separation" onClick={close}>
          <Icon name="close" size={20} />
        </button>
      </header>
      {job.busy ? (
        <>
          <section className="parts-body separation-progress" role="status">
            {job.waiting ? <div>Waiting in queue</div> : (
              <>
                <div>Separating parts<span>{job.progress === null ? 'Preparing…' : job.progress + '%'}</span></div>
                <progress aria-label="Separation progress" max="100" value={job.progress ?? undefined} />
              </>
            )}
            <SeparationDetails job={job.current} modules={job.modules} />
          </section>
          <footer className="parts-footer">
            <button className="soft" onClick={() => navigate('/processes')}>View processes</button>
            <button className="solid push" onClick={close}>Back to mixer</button>
          </footer>
        </>
      ) : (
        <>
          <section className="parts-body" aria-label="Separation options">
            {!track.original ? (
              <p role="alert">This song needs its original recording to separate more parts.</p>
            ) : failed ? (
              <p role="alert">
                Could not load separation options.{' '}
                <button className="soft" onClick={() => {
                  setFailed(false)
                  setRetry(retry + 1)
                }}>Retry</button>
              </p>
            ) : !catalog ? (
              <p role="status">Loading options…</p>
            ) : !modules.length ? (
              <p>All available parts have been separated.</p>
            ) : (
              <>
                <p>Choose which results to add to your mix after separation.</p>
                <SeparationChoices
                  modules={modules}
                  requested={requested}
                  completed={completed}
                  onChange={setChoices}
                />
              </>
            )}
          </section>
          {job.error && <p className="parts-notice" role="alert">{job.error}</p>}
          <footer className="parts-footer">
            <span aria-live="polite">{plan.length > 0 && (plan.length === 1 ? '1 separation' : plan.length + ' separations')}</span>
            <button className="solid push" disabled={!ready} onClick={() => job.start(plan)}>
              <Icon name="separate" /> {job.willQueue ? 'Add to queue' : 'Separate'}
            </button>
          </footer>
        </>
      )}
    </>
  )
}
