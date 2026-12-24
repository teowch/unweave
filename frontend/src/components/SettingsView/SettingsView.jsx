import { useLocation, useNavigate } from 'react-router-dom'
import { getSystemInfo, isElectron } from '../../services/api'
import Icon from '../common/Icon'
import { HardDriveIcon } from '../common/Icons'
import SettingsPage from './SettingsPage'
import './SettingsView.css'

function Fact({ label, children }) {
  return (
    <div className="pref">
      <dt>{label}</dt>
      <dd>{children ?? 'Unavailable'}</dd>
    </div>
  )
}

function Storage({ info }) {
  const { disk_total_gb: total, disk_free_gb: free, disk_used_percent: used } = info
  const available = total > 0 && Number.isFinite(free)
  const percent = used ?? (available ? Math.round(100 * (1 - free / total)) : null)

  return (
    <figure className="settings-frame disk-space">
      <figcaption><HardDriveIcon size={16} />Storage</figcaption>
      {available ? (
        <div className="disk-info">
          <p><strong>{free} GB</strong> free</p>
          <meter min="0" max="100" value={percent} aria-label="Disk space used" />
          <div><span>{percent}% used</span><span>{total} GB total</span></div>
        </div>
      ) : <span>Disk space unavailable</span>}
    </figure>
  )
}

function GpuSetup({ busy }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  return (
    <details className="gpu-options">
      <summary>GPU setup<Icon name="down" size={16} /></summary>
      {isElectron ? (
        <div>
          <p>Run setup again if you changed your graphics card or drivers. Unweave will check your GPU and may reinstall processing packages.</p>
          {busy && <p role="status">Wait for the current separation to finish before running setup.</p>}
          <button className="soft" disabled={busy} onClick={() => navigate('/setup?mode=redetect', { state, replace: true })}>
            Re-detect GPU
          </button>
        </div>
      ) : <p>Open the desktop app to run GPU setup.</p>}
    </details>
  )
}

function SystemOverview({ info, busy }) {
  const accelerated = info.gpu_accelerated
  const provider = info.execution_provider
  return (
    <div className="settings system-overview">
      <div className="pref-groups">
        <section>
          <h3>Audio processing</h3>
          <dl>
            <Fact label="GPU acceleration">
              {accelerated == null ? 'Unavailable' : accelerated ? (
                <span className="system-ok"><Icon name="check" size={16} />{provider ? `Available · ${provider}` : 'Available'}</span>
              ) : 'Off · Using CPU'}
            </Fact>
            {info.gpu_name && <Fact label="Graphics card">{info.gpu_name}</Fact>}
            {info.gpu_memory_gb != null && <Fact label="Video memory">{info.gpu_memory_gb} GB</Fact>}
            <Fact label="FFmpeg">
              {info.ffmpeg_available == null ? 'Unavailable' : info.ffmpeg_available ? (
                <span className="system-ok"><Icon name="check" size={16} />Installed</span>
              ) : <span className="settings-warning">Not found</span>}
            </Fact>
          </dl>
          <GpuSetup busy={busy} />
        </section>
        <section>
          <h3>Device</h3>
          <dl>
            <Fact label="Operating system">{info.os_info}</Fact>
            <Fact label="Processor">{info.processor}</Fact>
            <Fact label="Logical processors">{info.cpu_count}</Fact>
          </dl>
        </section>
      </div>
      <div className="pref-groups">
        <Storage info={info} />
        <section>
          <h3>Software versions</h3>
          <dl>
            <Fact label="Audio Separator">{info.audio_separator_version}</Fact>
            <Fact label="PyTorch">{info.pytorch_version}</Fact>
            <Fact label="ONNX Runtime">{info.onnxruntime_version}</Fact>
            <Fact label="Python">{info.python_version}</Fact>
          </dl>
        </section>
      </div>
    </div>
  )
}

export default function SystemView({ onBack, busy }) {
  return (
    <SettingsPage title="System" onBack={onBack} load={getSystemInfo} subject="system information" refreshable>
      {info => <SystemOverview info={info} busy={busy} />}
    </SettingsPage>
  )
}
