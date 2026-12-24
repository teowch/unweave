import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getModules } from '../../services/api'
import { DEFAULT_PRESET, choosePreset, resolveModules, validateAudioSource } from '../../services/moduleSelection'
import { makeDemo } from '../../services/demo'
import { PageHeader } from '../common/Header'
import Icon from '../common/Icon'
import Cover from '../common/Cover'
import SeparationReview from './SeparationReview'
import './UploadView.css'

const SINGLE_FILE_MESSAGE = 'Choose one song at a time.'
const fileName = (file) => file?.name.replace(/\.[^.]+$/, '').slice(0, 80) || ''

export default function UploadView({ queue }) {
  const navigate = useNavigate()
  const { file: dropped, multipleFiles } = useLocation().state || {}
  const filePicker = useRef(null)
  const [source, setSource] = useState('file')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState(dropped)
  const [name, setName] = useState(fileName(dropped))
  const [review, setReview] = useState(!!dropped && !validateAudioSource('file', dropped))
  const [error, setError] = useState(() => {
    if (multipleFiles) return SINGLE_FILE_MESSAGE
    return dropped ? validateAudioSource('file', dropped) : null
  })
  const [dragging, setDragging] = useState(false)
  const [modules, setModules] = useState([])
  const [requested, setSelection] = useState([DEFAULT_PRESET])
  const selection = choosePreset(requested)
  const plan = resolveModules(selection, modules) || []
  const [moduleError, setModuleError] = useState('')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const sourceLabel = file ? file.name : review ? new URL(url).hostname : ''
  const busy = !!(queue.status && !queue.status.isFinished)
  useEffect(() => {
    let ignore = false
    getModules()
      .then((data) => {
        if (ignore) return
        const catalog = data.modules || []
        setModules(catalog)
        setSelection(catalog.some((option) => option.id === DEFAULT_PRESET) ? [DEFAULT_PRESET] : [])
        setModuleError(catalog.length ? '' : 'No separation options are available. Retry loading them.')
      })
      .catch(() => {
        if (!ignore) setModuleError('Could not load separation options. Check that Unweave is running.')
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [attempt])
  function choose(input) {
    const problem = validateAudioSource(input ? 'file' : 'url', input, url)
    setError(problem)
    if (problem) return
    setFile(input)
    setName(fileName(input))
    setReview(true)
  }
  function submit(e) {
    e.preventDefault()
    if (!plan.length || loading || moduleError || (file && !name.trim())) return
    queue.enqueue({ file, url: file ? '' : url.trim(), name: name.trim(), modules: plan })
    navigate('/library', { replace: true })
  }
  return (
    <div className="studio adding">
      <section className="importer">
        <PageHeader title="Add song" back="Songs" status={queue.status}>
          {review ? (
            <button
              className="soft push"
              onClick={() => {
                setReview(false)
                setFile(null)
                setError(null)
              }}
            >
              Change song
            </button>
          ) : (
            <div className="switch push" role="group" aria-label="Song source">
              <button
                aria-pressed={source === 'file'}
                onClick={() => {
                  setSource('file')
                  setError(null)
                }}
              >
                <Icon name="music" />
                Audio file
              </button>
              <button
                aria-label="Song link"
                aria-pressed={source === 'url'}
                onClick={() => {
                  setSource('url')
                  setError(null)
                }}
              >
                <Icon name="link" />
                Link
              </button>
            </div>
          )}
        </PageHeader>
        {!review ? (
          <>
            {source === 'file' ? (
              <div
                className={'dropzone' + (dragging ? ' over' : '')}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  if (e.dataTransfer.files.length === 1) choose(e.dataTransfer.files[0])
                  else setError(SINGLE_FILE_MESSAGE)
                }}
              >
                <input
                  ref={filePicker}
                  type="file"
                  hidden
                  accept=".mp3,.wav,.flac,.ogg"
                  aria-label="Audio file"
                  onChange={(e) => {
                    if (e.target.files[0]) choose(e.target.files[0])
                    e.target.value = ''
                  }}
                />
                <div className="drop-icon">
                  <Icon name="music" size={26} />
                </div>
                <strong>Drop an audio file here</strong>
                <span className="small">MP3, WAV, FLAC or OGG</span>
                <button className="solid" onClick={() => filePicker.current.click()}>
                  Choose file
                </button>
              </div>
            ) : (
              <form
                className="linkbox"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault()
                  choose(null)
                }}
              >
                <label htmlFor="song-url">Song link</label>
                <div className="link-entry flex">
                  <input
                    type="url"
                    id="song-url"
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value)
                      setError(null)
                    }}
                    aria-invalid={!!error}
                    placeholder="Paste an audio or video link"
                  />
                  <button className="solid" disabled={!url.trim()} type="submit">
                    Use link
                  </button>
                </div>
              </form>
            )}
            {error && (
              <div id="uw-add-error" role="alert">
                {error}
              </div>
            )}
            <div className="or">or</div>
            <div className="demo-song flex">
              <Cover song={{ id: 'Night Drive' }} />
              <div className="file-id">
                <strong>Night Drive</strong>
                <span className="small">Demo song · 0:16</span>
              </div>
              <button className="soft push" onClick={() => choose(makeDemo())}>
                Use demo
              </button>
            </div>
          </>
        ) : (
          <form className="song-review" onSubmit={submit}>
            <div className="chosen-song flex">
              <Cover song={{ id: file?.name || url }} />
              <div className="file-id">
                <label className="name-field">
                  Song name
                  <input
                    id="uw-song-name"
                    maxLength={80}
                    value={name}
                    placeholder={file ? 'Enter a song name' : 'Use title from link'}
                    required={!!file}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <span className="small" title={sourceLabel}>{sourceLabel}</span>
              </div>
            </div>
            {loading ? (
              <p role="status">Loading separation options…</p>
            ) : (
              !moduleError && (
                <SeparationReview modules={modules} selection={selection} plan={plan} onChange={setSelection} />
              )
            )}
            <div className="review-footer flex">
              {busy && <span className="small">This song will follow the current separation.</span>}
              <button
                className="solid push"
                disabled={!plan.length || loading || !!moduleError || (!!file && !name.trim())}
              >
                <Icon name="separate" />
                {busy ? 'Add to queue' : 'Separate song'}
              </button>
            </div>
          </form>
        )}
        {moduleError && (
          <div role="alert" id="uw-add-error">
            {moduleError}{' '}
            <button
              className="soft"
              onClick={() => {
                setLoading(true)
                setAttempt(attempt + 1)
              }}
            >
              Retry options
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
