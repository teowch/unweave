import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import './SetupView.css'

function size(bytes) {
  return bytes >= 1e9 ? (bytes / 1e9).toFixed(2) + ' GB' : Math.ceil(bytes / 1e6) + ' MB'
}

export default function SetupView({ required, onSetupComplete }) {
  const desktop = window.electronAPI
  const navigate = useNavigate()
  const { state } = useLocation()
  const [params] = useSearchParams()
  const redetect = params.get('mode') === 'redetect' && !required
  const [plan, setPlan] = useState(null)
  const [device, setDevice] = useState('')
  const [update, setUpdate] = useState(null)
  const [error, setError] = useState('')
  const selected = plan?.options?.find(item => item.device === device)

  useEffect(() => {
    if (!desktop) return
    let mounted = true
    const unsubscribe = desktop.onGpuSetupProgress(setUpdate)
    desktop.getSetupPlan().then(async result => {
      if (!mounted) return
      if (result.running) {
        setUpdate({ step: 'Resuming setup', progress: 0 })
        // Reattach to the single in-flight operation after a window reload.
        await desktop.startGpuSetup()
        if (!mounted) return
        onSetupComplete()
        return
      }
      if (result.current && !redetect) {
        onSetupComplete()
        return
      }
      setPlan(result)
      setDevice(result.options?.find(item => item.device === result.current)?.device || result.options?.[0]?.device)
      setError(result.error)
    }).catch(err => {
      if (mounted) {
        setUpdate(null)
        setError(err.message)
      }
    })
    return () => { mounted = false; unsubscribe() }
  }, [desktop, redetect, onSetupComplete])

  function finish() {
    onSetupComplete()
    navigate(redetect ? '/system' : '/library', { state, replace: true })
  }

  async function install() {
    setUpdate({ step: 'Preparing setup', progress: 0 })
    setError('')
    try {
      await desktop.startGpuSetup(device)
      finish()
    } catch (err) {
      const next = await desktop.getSetupPlan()
      setPlan(next)
      setError(next.error || err.message)
      setUpdate(null)
    }
  }

  return (
    <section className="studio engine-setup">
      <div className="engine-panel">
        {!desktop || plan?.development ? (
          <><p>Engine setup is available in the installed desktop app.</p>
            <button className="soft" onClick={finish}>Back</button></>
        ) : update ? (
          <div role="status">
            <div className="flex"><h2>{update.step}</h2><strong className="push tabular">{update.progress}%</strong></div>
            <progress max="100" value={update.progress} />
            <div className="flex">
              <p>{update.detail}</p>
              {update.progress < 90 && <button className="soft push" onClick={() => desktop.cancelSetup()}>Cancel</button>}
            </div>
          </div>
        ) : plan ? (
          <>
            <h2>Choose how to separate songs</h2>
            <p>Processing runs on this computer. Unweave downloads each separation model the first time you use it.</p>
            {plan.options.map(item => (
              <label key={item.device} className="flex">
                <input type="radio" name="device" checked={device === item.device} onChange={() => setDevice(item.device)} />
                <span><strong>{item.name}</strong>
                  <small>{item.device === 'cpu' ? 'Slower processing' : item.device.toUpperCase() + ' acceleration'}</small>
                </span>
                <span className="push">{item.bytes ? size(item.bytes) : 'Installed'}</span>
              </label>
            ))}
            {plan.note && <p>{plan.note}</p>}
            {error && <p role="alert">{error}</p>}
            <div className="flex">
              <p>{selected?.bytes ? 'Allow ' + size(selected.space) + ' of free space for setup.' : 'No engine download needed.'}</p>
              <div className="push flex">
                {redetect && plan.current && <button onClick={finish}>Back</button>}
                <button className="solid" disabled={!selected} onClick={install}>
                  {selected?.bytes ? 'Download ' + size(selected.bytes) : 'Start engine'}
                </button>
              </div>
            </div>
          </>
        ) : error ? (
          <><p role="alert">{error}</p><button className="soft" onClick={() => window.location.reload()}>Retry</button></>
        ) : <p role="status">Checking the audio engine…</p>}
      </div>
    </section>
  )
}
