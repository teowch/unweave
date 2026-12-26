import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { acknowledgeProcessing, discardProcessing, getActiveJob, getHistory, getProject, isElectron, recoverProcessing } from './services/api'
import { createSSEConnection } from './services/sse'
import './App.css'

import { initialPresetStems } from './services/moduleSelection'
import { useSeparationQueue } from './hooks/useSeparationQueue'
import { applyPreferences, applyTheme, defaults, read, save } from './services/studio'
import Header, { PageHeader } from './components/common/Header'
import Preferences from './components/SettingsView/Preferences'
import './studio.css'
import UploadView from './components/UploadView/UploadView'
import ProcessesView from './components/CurrentProcessing/ProcessesView'
import LibraryView from './components/LibraryView/LibraryView'
import EditorView from './components/EditorView/EditorView'
import ModelsView from './components/ModelsView/ModelsView'
import SystemView from './components/SettingsView/SettingsView'
import SetupView from './components/SetupView/SetupView'
import NotFound from './components/NotFound'
import { ContextMenuProvider } from './components/ContextMenu/ContextMenuProvider'
import RecoveryPrompt from './components/RecoveryPrompt/RecoveryPrompt'

const CONSISTENCY_RETRY_MS = 1500
const ACTIVE_JOB_HYDRATION_ATTEMPTS = 6
const ACTIVE_JOB_HYDRATION_DELAY_MS = 250

const RECOVERY_STATES = new Set(['awaiting_recovery', 'recovering', 'interrupted'])

function UtilityPage({ title, back = 'Songs', children }) {
  return (
    <>
      <div className="studio utility-nav">
        <PageHeader title={title} back={back} />
      </div>
      {children}
    </>
  )
}

const normalizeActiveJobSnapshot = (snapshot) => {
  if (!snapshot?.job) {
    return null
  }

  const recovery = snapshot.recovery || {}

  const outputs = new Map(snapshot.batches?.map((batch) => [batch.module_id, batch.output_paths]))
  const steps = Array.isArray(snapshot.steps)
    ? snapshot.steps.map((step) => ({ ...step, outputs: outputs.get(step.id) }))
      .sort((left, right) => (left.order || 0) - (right.order || 0))
    : []
  const currentStep = steps.find((step) => step.state === 'running')
    || steps[steps.length - 1]
    || null
  const overallProgress = Number.isFinite(snapshot.overall_progress)
    ? Math.max(0, Math.min(100, Math.round(snapshot.overall_progress)))
    : 0

  return {
    jobId: snapshot.job.id,
    additional: snapshot.job.requested_by === 'separate_more',
    projectId: snapshot.job.project_id,
    projectName: snapshot.project?.name || snapshot.job.source_name || 'Untitled Project',
    state: snapshot.job.state,
    canSafeResume: Boolean(recovery.canSafeResume),
    canRerunFromSource: Boolean(recovery.canRerunFromSource),
    recoveryMode: recovery.recoveryMode || 'discard_only',
    recoveryMessage: recovery.recoveryMessage || null,
    completionAcknowledgedAt: snapshot.job.completion_acknowledged_at || null,
    steps,
    currentStep,
    overallProgress,
    isFinished: snapshot.job.state === 'completed',
    canCancel: !!snapshot.can_cancel,
    modelDownload: snapshot.model_download,
  }
}

const wait = (delay) => new Promise((resolve) => {
  window.setTimeout(resolve, delay)
})

const isConsistencyRetryable = (error) => {
  const status = error?.response?.status
  const payload = error?.response?.data || {}
  return status === 409
    || status === 423
    || payload.consistency_checking === true
    || payload.status === 'consistency_checking'
}

const ProjectStateScreen = ({ title, message, isRetrying = false }) => (
  <div className="project-state-screen">
    <div className="project-state-card">
      <h2>{title}</h2>
      <p>{message}</p>
      {isRetrying ? <div className="project-state-loader" /> : null}
    </div>
  </div>
)

function MixerRoute({ songs, loading, error, retry }) {
  const navigate = useNavigate()
  const recent = read('recent', []).find((id) => songs.some((song) => song.id === id))
  if (recent) return <Navigate to={'/library/' + recent} replace />
  return (
    <div className="studio">
      <section className="library">
        <PageHeader title="Mixer" />
        <div className="empty-library">
          {loading ? <p role="status">Loading songs…</p> : error ? (
            <><p role="alert">Could not load your songs.</p><button className="soft" onClick={retry}>Retry</button></>
          ) : (
            <>
              <h3>{songs.length ? 'Choose a song to mix' : 'Add your first song to start mixing'}</h3>
              <div className="flex">
                {songs.length > 0 && <button className="solid" onClick={() => navigate('/library')}>Choose from Songs</button>}
                <button className={songs.length ? 'soft' : 'solid'} onClick={() => navigate('/split')}>Add song</button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  )
}

const EditorRoute = ({ onProjectUpdated, prefs, queue, suspended }) => {
  const { id } = useParams()
  const [track, setTrack] = useState(null)
  const [loadingProject, setLoadingProject] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [consistencyMessage, setConsistencyMessage] = useState(null)
  const retryTimeoutRef = useRef(null)
  const repairSseRef = useRef(null)
  const defaultConsistencyMessage = 'We found an inconsistency while loading this project. Consistency is being verified and this page will reload when ready.'

  const clearRetry = () => {
    if (retryTimeoutRef.current) {
      window.clearTimeout(retryTimeoutRef.current)
      retryTimeoutRef.current = null
    }
  }

  const closeRepairListener = () => {
    if (repairSseRef.current) {
      repairSseRef.current.close()
      repairSseRef.current = null
    }
  }

  const loadProject = useCallback(async ({ silent = false } = {}) => {
    clearRetry()

    if (!silent) {
      setLoadingProject(true)
    }

    try {
      const project = await getProject(id)
      setTrack(project)
      setNotFound(false)
      setConsistencyMessage(null)
      if (onProjectUpdated) {
        await onProjectUpdated()
      }
      return project
    } catch (err) {
      if (isConsistencyRetryable(err)) {
        setConsistencyMessage(
          err.response?.data?.message
          || defaultConsistencyMessage
        )
        return null
      }

      setTrack(null)
      setConsistencyMessage(null)
      setNotFound(err.response?.status === 404)
      return null
    } finally {
      if (!silent) {
        setLoadingProject(false)
      }
    }
  }, [defaultConsistencyMessage, id, onProjectUpdated])

  const handleConsistencyIssue = useCallback((message) => {
    setConsistencyMessage(message || defaultConsistencyMessage)
  }, [defaultConsistencyMessage])

  useEffect(() => {
    loadProject()

    return () => {
      clearRetry()
      closeRepairListener()
    }
  }, [loadProject])

  useEffect(() => {
    closeRepairListener()
    clearRetry()

    if (!consistencyMessage) {
      return undefined
    }

    repairSseRef.current = createSSEConnection(id, {
      onRepairStarted: (data) => {
        if (data?.message) {
          setConsistencyMessage(data.message)
        }
      },
      onRepairCompleted: () => {
        loadProject({ silent: true })
      },
      onRepairFailed: (data) => {
        setConsistencyMessage(
          data?.message
          || 'Consistency verification failed. Please retry loading this project.'
        )
      },
    })

    retryTimeoutRef.current = window.setTimeout(() => {
      loadProject({ silent: true })
    }, CONSISTENCY_RETRY_MS)

    return () => {
      clearRetry()
      closeRepairListener()
    }
  }, [consistencyMessage, id, loadProject])

  if (loadingProject) return <UtilityPage title="Mix"><div className="loader" /></UtilityPage>
  if (consistencyMessage) {
    return (
      <UtilityPage title="Mix">
        <ProjectStateScreen
          title="Checking Project Consistency"
          message={consistencyMessage}
          isRetrying={true}
        />
      </UtilityPage>
    )
  }
  if (notFound) return <UtilityPage title="Song not found"><NotFound /></UtilityPage>
  if (!track) return <UtilityPage title="Mix"><ProjectStateScreen title="Could not open this song" /></UtilityPage>

  return (
    <EditorView
      key={id}
      track={track}
      prefs={prefs}
      queue={queue}
      suspended={suspended}
      onProjectRefresh={() => loadProject({ silent: true })}
      onConsistencyIssue={handleConsistencyIssue}
    />
  )
}

function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const [prefs, setPrefs] = useState(() => ({ ...defaults, ...read('prefs', {}) }))
  useLayoutEffect(() => applyTheme(prefs.theme), [prefs.theme])
  useLayoutEffect(() => {
    applyPreferences(prefs)
    save('prefs', prefs)
  }, [prefs])
  const [library, setLibrary] = useState([])
  const [libraryLoading, setLibraryLoading] = useState(true)
  const [libraryError, setLibraryError] = useState(null)
  const [activeJob, setActiveJob] = useState(null)
  const [completedJob, setCompletedJob] = useState(null)
  const [results, setResults] = useState(() => read('results', []))
  const [lastCompletedJob, setLastCompletedJob] = useState(null)
  const [recoveryJob, setRecoveryJob] = useState(null)
  const [recoveryPendingAction, setRecoveryPendingAction] = useState(null)
  const [recoveryError, setRecoveryError] = useState(null)
  const [isConfirmingDiscard, setIsConfirmingDiscard] = useState(false)
  const [processingRefreshError, setProcessingRefreshError] = useState(null)
  const [setupRequired, setSetupRequired] = useState(() => {
    if (!isElectron || !window.electronAPI) return false
    return window.electronAPI.isSetupRequired === true
  })
  const subscribedProject = useRef(null)
  const activeSseRef = useRef(null)
  const activeJobRef = useRef(null)
  const hydrateActiveProcessingRef = useRef(null)

  const closeActiveSse = useCallback(() => {
    if (activeSseRef.current) {
      subscribedProject.current = null
      activeSseRef.current.close()
      activeSseRef.current = null
    }
  }, [])

  const subscribeToActiveJob = useCallback((projectId) => {
    if (!projectId) {
      closeActiveSse()
      return
    }

    if (subscribedProject.current === projectId) return
    closeActiveSse()
    subscribedProject.current = projectId
    activeSseRef.current = createSSEConnection(projectId, {
      onProcessingUpdated: async () => {
        if (hydrateActiveProcessingRef.current) {
          await hydrateActiveProcessingRef.current()
        }
      },
      onIdChanged: async (data) => {
        if (!data?.new_id) {
          return
        }

        if (hydrateActiveProcessingRef.current) {
          await hydrateActiveProcessingRef.current(data.new_id)
        }
      },
      onError: (data) => {
        if (data?.message === 'unknown job_id') {
          return
        }

        console.error('Active processing stream error', data)
      },
      onDone: async () => {
        if (hydrateActiveProcessingRef.current) {
          await hydrateActiveProcessingRef.current()
        }
      },
      onConnectionError: (error) => {
        console.error('Failed to subscribe to active processing updates', error)
      },
    })
  }, [closeActiveSse])

  const hydrateActiveProcessing = useCallback(async (expectedProjectId = null, options = {}) => {
    const { preserveSubscriptionOnEmpty = false } = options
    let lastError = null

    for (let attempt = 0; attempt < ACTIVE_JOB_HYDRATION_ATTEMPTS; attempt += 1) {
      try {
        const response = await getActiveJob()
        const normalized = normalizeActiveJobSnapshot(response?.active_job)

        if (!normalized) {
          if (expectedProjectId && attempt < ACTIVE_JOB_HYDRATION_ATTEMPTS - 1) {
            await wait(ACTIVE_JOB_HYDRATION_DELAY_MS)
            continue
          }

          if (!preserveSubscriptionOnEmpty) {
            closeActiveSse()
            activeJobRef.current = null
            setActiveJob(null)
          }
          setProcessingRefreshError(null)
          return null
        }

        if (expectedProjectId && normalized.projectId !== expectedProjectId) {
          if (attempt < ACTIVE_JOB_HYDRATION_ATTEMPTS - 1) {
            await wait(ACTIVE_JOB_HYDRATION_DELAY_MS)
            continue
          }
        }

        if (normalized.isFinished) {
          const mixKey = 'mix:' + normalized.projectId
          const ids = initialPresetStems(response.active_job.batches)
          if (ids && !read(mixKey, null)) save(mixKey, { ids })
          closeActiveSse()
          activeJobRef.current = null
          setActiveJob(null)
          setCompletedJob((current) => (
            current?.jobId === normalized.jobId
              ? current
              : normalized
          ))
          setProcessingRefreshError(null)
          return normalized
        }

        if (RECOVERY_STATES.has(normalized.state)) {
          closeActiveSse()
          activeJobRef.current = null
          setActiveJob(null)
          setCompletedJob(null)
          setRecoveryJob(normalized)
          setProcessingRefreshError(null)
          return normalized
        }

        activeJobRef.current = normalized
        setCompletedJob(null)
        setRecoveryJob(null)
        setRecoveryError(null)
        setIsConfirmingDiscard(false)
        setActiveJob(normalized)
        setProcessingRefreshError(null)
        subscribeToActiveJob(normalized.projectId)
        return normalized
      } catch (error) {
        lastError = error

        if (attempt < ACTIVE_JOB_HYDRATION_ATTEMPTS - 1) {
          await wait(ACTIVE_JOB_HYDRATION_DELAY_MS)
          continue
        }
      }
    }

    console.error('Failed to load active processing snapshot', lastError)
    setProcessingRefreshError(lastError?.userMessage || lastError?.message || 'Processing status could not be refreshed.')
    return null
  }, [closeActiveSse, subscribeToActiveJob])

  useEffect(() => {
    hydrateActiveProcessingRef.current = hydrateActiveProcessing
  }, [hydrateActiveProcessing])

  const handleSetupComplete = useCallback(() => {
    setSetupRequired(false)
  }, [])

  const refreshLibrary = useCallback(async () => {
    try {
      const data = await getHistory()
      setLibrary(data)
      setLibraryError(null)
      return data
    } catch (err) {
      console.error('Failed to load library', err)
      setLibraryError('Library unavailable')
      return []
    } finally {
      setLibraryLoading(false)
    }
  }, [])

  useEffect(() => {
    if (setupRequired) {
      return undefined
    }

    let cancelled = false
    const refreshTimeout = window.setTimeout(() => {
      refreshLibrary()
        .then(() => {
          if (cancelled) {
            return
          }
        })
        .catch((err) => {
          if (!cancelled) {
            console.error('Failed to load library', err)
          }
        })
    }, 0)

    return () => {
      window.clearTimeout(refreshTimeout)
      cancelled = true
    }
  }, [refreshLibrary, setupRequired])

  useEffect(() => {
    if (setupRequired) {
      return undefined
    }

    const hydrateTimeout = window.setTimeout(() => {
      hydrateActiveProcessing()
    }, 0)

    return () => {
      window.clearTimeout(hydrateTimeout)
      closeActiveSse()
    }
  }, [closeActiveSse, hydrateActiveProcessing, setupRequired])

  useEffect(() => {
    if (!completedJob?.isFinished) {
      return undefined
    }

    const completionTimeout = window.setTimeout(() => {
      refreshLibrary()

      // Acknowledging a result frees the engine. Keep a short list of links
      // separately, without retaining source paths, URLs or song names.
      const { jobId, projectId, additional, steps } = completedJob
      const modules = steps.filter((step) => step.kind === 'module').map((step) => step.id)
      setResults((old) => old[0]?.jobId === jobId ? old :
        [{ jobId, projectId, additional, modules }, ...old.filter((item) => item.jobId !== jobId)].slice(0, 25))
      setLastCompletedJob(completedJob)
      setCompletedJob(null)
    }, 0)

    return () => {
      window.clearTimeout(completionTimeout)
    }
  }, [completedJob, refreshLibrary])

  useEffect(() => save('results', results), [results])

  const hasGlobalProcessingState = Boolean(activeJob)
  const isRecoveryGateOpen = Boolean(recoveryJob)

  useLayoutEffect(() => {
    const titleBar = document.getElementById('window-titlebar')
    if (titleBar) titleBar.inert = isRecoveryGateOpen
  }, [isRecoveryGateOpen])

  const handleProcessingStarted = useCallback(async (startPayload = null) => {
    const snapshot = startPayload?.job ? startPayload : null
    const expectedProjectId = typeof startPayload === 'string'
      ? startPayload
      : startPayload?.projectId || null
    const normalized = normalizeActiveJobSnapshot(snapshot)

    if (normalized) {
      setLastCompletedJob(null)
      setCompletedJob(null)
      setRecoveryJob(null)
      setRecoveryError(null)
      setIsConfirmingDiscard(false)
      setProcessingRefreshError(null)
      activeJobRef.current = normalized
      setActiveJob(normalized)
      subscribeToActiveJob(normalized.projectId)
      return normalized
    }

    if (typeof startPayload === 'string' && expectedProjectId) {
      setLastCompletedJob(null)
      setCompletedJob(null)
      setRecoveryJob(null)
      setRecoveryError(null)
      setIsConfirmingDiscard(false)
      setProcessingRefreshError(null)
      subscribeToActiveJob(expectedProjectId)
      const hydrated = await hydrateActiveProcessing(null, { preserveSubscriptionOnEmpty: true })
      if (hydrated) {
        setLastCompletedJob(null)
        setCompletedJob(null)
        setProcessingRefreshError(null)
      }
      return hydrated
    }

    const hydrated = await hydrateActiveProcessing(expectedProjectId)
    if (hydrated) {
      setLastCompletedJob(null)
      setCompletedJob(null)
      if (!RECOVERY_STATES.has(hydrated.state)) {
        setRecoveryJob(null)
      }
      setRecoveryError(null)
      setIsConfirmingDiscard(false)
      setProcessingRefreshError(null)
    }
    return hydrated
  }, [hydrateActiveProcessing, subscribeToActiveJob])

  const acknowledgeFinishedJob = useCallback(async (job) => {
    if (!job?.jobId) {
      return true
    }

    try {
      await acknowledgeProcessing(job.jobId)
      setProcessingRefreshError(null)
      return true
    } catch (error) {
      console.error('Failed to acknowledge finished processing', error)
      setProcessingRefreshError(
        error?.userMessage
        || error?.response?.data?.error
        || 'Processing status could not be refreshed.'
      )
      return false
    }
  }, [])

  const handleDismissCompletedState = useCallback(async (deleted = false) => {
    if (lastCompletedJob && !deleted) {
      const acknowledged = await acknowledgeFinishedJob(lastCompletedJob)
      if (!acknowledged) return false
    }

    setLastCompletedJob(null)
    return true
  }, [acknowledgeFinishedJob, lastCompletedJob])

  async function clearResults() {
    if (await handleDismissCompletedState()) setResults([])
  }

  const handleRecoverProcessing = useCallback(async (mode) => {
    if (!recoveryJob?.jobId) {
      return
    }

    setRecoveryPendingAction(mode)
    setRecoveryError(null)

    try {
      await recoverProcessing(recoveryJob.jobId, mode)
      navigate('/processes', { replace: true })
      const refreshed = await hydrateActiveProcessing(recoveryJob.projectId)

      if (!refreshed || !RECOVERY_STATES.has(refreshed.state)) {
        setRecoveryJob(null)
        setRecoveryError(null)
        setIsConfirmingDiscard(false)
      }
    } catch (error) {
      console.error('Failed to recover processing', error)
      setRecoveryError(
        error?.userMessage
        || error?.response?.data?.error
        || 'Review the interrupted project details and choose rerun from source or discard the project.'
      )
    } finally {
      setRecoveryPendingAction(null)
    }
  }, [hydrateActiveProcessing, navigate, recoveryJob])

  const handleDiscardRecovery = useCallback(async () => {
    if (!recoveryJob?.jobId) {
      return
    }

    setRecoveryPendingAction('discard')
    setRecoveryError(null)

    try {
      await discardProcessing(recoveryJob.jobId)
      closeActiveSse()
      activeJobRef.current = null
      setRecoveryJob(null)
      setActiveJob(null)
      setCompletedJob(null)
      setLastCompletedJob(null)
      setIsConfirmingDiscard(false)
      setProcessingRefreshError(null)
      await refreshLibrary()
    } catch (error) {
      console.error('Failed to discard interrupted processing', error)
      setRecoveryError(
        error?.userMessage
        || error?.response?.data?.error
        || 'Discard could not be completed. Review the interrupted project details and try again.'
      )
    } finally {
      setRecoveryPendingAction(null)
    }
  }, [closeActiveSse, recoveryJob, refreshLibrary])

  const queue = useSeparationQueue({
    latest: results[0],
    active: activeJob, finished: lastCompletedJob, blocked: isRecoveryGateOpen || setupRequired || completedJob,
    dismiss: handleDismissCompletedState, start: handleProcessingStarted, hydrate: hydrateActiveProcessing, refresh: refreshLibrary,
  })

  const path = location.pathname.replace(/\/+$/, '') || '/'
  const settingsOpen = path === '/settings'
  const systemOpen = path === '/system'
  const setupOpen = setupRequired || path === '/setup'
  const navigationLocked = isRecoveryGateOpen || (setupOpen && isElectron)
  const showingSettings = settingsOpen || systemOpen || setupOpen
  // Settings can cover the comparison, which can itself cover a song draft
  // or the Separate more dialog. Keep each page mounted with its own scroll position.
  const pagePath = showingSettings ? location.state?.from : path
  const comparing = pagePath === '/models'
  const comparison = location.state?.comparison
  const sourcePath = comparing ? comparison?.from : pagePath
  const importing = queue.status && !queue.status.additional && !queue.status.isFinished
  const songs = importing ? library.filter((song) => song.id !== queue.status.projectId) : library
  const suspended = showingSettings || comparing
  const closeComparison = useCallback(() => {
    if (sourcePath) navigate(-1)
    else navigate('/library', { replace: true })
  }, [navigate, sourcePath])
  useEffect(() => {
    if (!comparing || showingSettings || navigationLocked) return
    const trigger = document.querySelector('.compare-separations')
    function escape(event) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault()
        closeComparison()
      }
    }
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('keydown', escape)
      trigger?.focus({ preventScroll: true })
    }
  }, [comparing, showingSettings, navigationLocked, closeComparison])
  const toggleSettings = useCallback(() => {
    if (navigationLocked) return
    if (settingsOpen) {
      if (location.state?.from) navigate(-1)
      else navigate('/library', { replace: true })
    } else if (systemOpen || setupOpen) {
      navigate('/settings', { replace: true, state: location.state })
    } else {
      navigate('/settings', { state: { from: path, comparison } })
    }
  }, [navigationLocked, setupOpen, settingsOpen, systemOpen, navigate, location.state, path, comparison])

  return (
    <ContextMenuProvider>
      <div className="app-container">
        <Header queue={queue} path={sourcePath} settingsOpen={settingsOpen} onSettings={toggleSettings} disabled={navigationLocked} />
        <main
          className={`main-content ${isRecoveryGateOpen ? 'main-content--locked' : ''}`}
          data-processing-state={hasGlobalProcessingState ? 'active' : 'idle'}
          inert={isRecoveryGateOpen}
          aria-hidden={isRecoveryGateOpen ? 'true' : 'false'}
        >
          <div className="main-route-content" key={sourcePath} hidden={suspended}>
            {!setupRequired && sourcePath && <Routes location={suspended ? sourcePath : location}>
              <Route path="/" element={<Navigate to="/library" replace />} />
              <Route path="/split" element={<UploadView queue={queue} />} />
              <Route path="/processes" element={<ProcessesView queue={queue} songs={library} results={results}
                clear={clearResults} error={processingRefreshError} />} />
              <Route path="/mixer" element={<MixerRoute songs={songs} loading={libraryLoading} error={libraryError} retry={refreshLibrary} />} />
              <Route path="/library" element={<LibraryView items={songs} refresh={refreshLibrary}
                loading={libraryLoading} error={libraryError} queue={queue}
                dismiss={handleDismissCompletedState} />} />
              <Route path="/library/:id" element={<EditorRoute suspended={suspended} prefs={prefs} queue={queue} onProjectUpdated={refreshLibrary} />} />
              <Route path="*" element={<UtilityPage title="Page not found"><NotFound /></UtilityPage>} />
            </Routes>}
          </div>
          {comparing && (
            <div className="main-route-content" hidden={showingSettings}>
              <ModelsView
                comparison={comparison}
                back={sourcePath === '/split' ? 'Add song' : sourcePath ? 'Separate more' : 'Songs'}
                onBack={closeComparison}
              />
            </div>
          )}
          {showingSettings && (
            <div className="main-route-content" key={location.pathname}>
              {setupOpen ? (
                <UtilityPage title={setupRequired ? 'Setting up Unweave' : 'GPU setup'} back={null}>
                  <SetupView required={setupRequired} onSetupComplete={handleSetupComplete} />
                </UtilityPage>
              ) : (
                <Routes>
                  <Route path="/settings" element={<Preferences prefs={prefs} onChange={setPrefs} onDone={toggleSettings} />} />
                  <Route path="/system" element={<SystemView onBack={toggleSettings} busy={Boolean(queue.status && !queue.status.isFinished)} />} />
                </Routes>
              )}
            </div>
          )}
        </main>
        <RecoveryPrompt
          recoveryJob={recoveryJob}
          pendingAction={recoveryPendingAction}
          errorMessage={recoveryError}
          confirmingDiscard={isConfirmingDiscard}
          onRecover={handleRecoverProcessing}
          onDiscard={handleDiscardRecovery}
          onStartDiscard={() => setIsConfirmingDiscard(true)}
          onCancelDiscard={() => setIsConfirmingDiscard(false)}
        />
      </div>
    </ContextMenuProvider>
  )
}

export default App
