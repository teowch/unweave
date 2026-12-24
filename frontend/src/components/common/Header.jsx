import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import Brand from './Brand'
import Icon from './Icon'

function BackButton({ destination, status, onBack }) {
  const navigate = useNavigate()
  const message = status?.isFinished
    ? 'New mix ready'
    : status
      ? 'Separating · ' + status.overallProgress + '%'
      : ''
  const label = 'Back to ' + destination
  return (
    <button
      type="button"
      className="back-link soft icon"
      onClick={onBack || (() => navigate('/library'))}
      aria-label={destination === 'Songs' ? destination : label}
      title={message ? label + ' · ' + message : label}
    >
      <Icon name="back" size={18} />
      {status && (
        <i
          aria-hidden="true"
          className={'status-dot' + (status.isFinished ? '' : ' working')}
          style={{ '--pct': Math.max(6, status.overallProgress) + '%' }}
        />
      )}
    </button>
  )
}

export function PageHeader({ title, back, onBack, status, song = false, children }) {
  return (
    <header
      className={'page-header flex ' + (song ? 'song-header' : 'page-title')}
      aria-labelledby={song ? 'uw-title' : undefined}
    >
      {back && <BackButton destination={back} status={status} onBack={onBack} />}
      {title && <h2>{title}</h2>}
      {children}
    </header>
  )
}

export default function Header({ settingsOpen, onSettings, disabled }) {
  const titleBar = document.getElementById('window-titlebar')
  const header = (
    <header className="nav flex">
      <Brand />
      <button
        type="button"
        className="settings-toggle icon push"
        title={settingsOpen ? 'Close settings' : 'Settings'}
        aria-label="Settings"
        aria-pressed={settingsOpen}
        disabled={disabled}
        onClick={onSettings}
      >
        <Icon name="settings" size={17} />
      </button>
    </header>
  )
  return titleBar ? createPortal(header, titleBar) : <div className="studio app-header">{header}</div>
}
