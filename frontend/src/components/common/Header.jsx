import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import Brand from './Brand'
import Icon from './Icon'
import QueueCloseDialog from './QueueCloseDialog'

function BackButton({ destination, onBack }) {
  const navigate = useNavigate()
  const label = 'Back to ' + destination
  return (
    <button
      type="button"
      className="back-link soft icon"
      onClick={onBack || (() => navigate('/library'))}
      aria-label={destination === 'Songs' ? destination : label}
      title={label}
    >
      <Icon name="back" size={18} />
    </button>
  )
}

export function PageHeader({ title, back, onBack, song = false, children }) {
  return (
    <header
      className={'page-header flex ' + (song ? 'song-header' : 'page-title')}
      aria-labelledby={song ? 'uw-title' : undefined}
    >
      {back && <BackButton destination={back} onBack={onBack} />}
      {title && <h2>{title}</h2>}
      {children}
    </header>
  )
}

export default function Header({ settingsOpen, onSettings, disabled, path, queue, recovering }) {
  const titleBar = document.getElementById('window-titlebar')
  const active = queue.status && !queue.status.isFinished
  const processing = active || !!queue.running || recovering
  const waiting = queue.items.filter((item) => item.state === 'waiting').length
  const failed = queue.items.some((item) => item.state === 'error')
  const mixer = path?.startsWith('/library/') || path === '/mixer'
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
  return (
    <div className="studio app-header">
      {titleBar ? createPortal(header, titleBar) : header}
      {window.electronAPI?.onQueueClose && (processing || waiting > 0) && (
        <QueueCloseDialog active={processing} waiting={waiting} />
      )}
      {!disabled && (
        <nav className="app-tabs" aria-label="Main">
          <Link to="/library" aria-current={path === '/library' || path === '/split' ? 'page' : undefined}>Songs</Link>
          <Link to={mixer ? path : '/mixer'} aria-current={mixer ? 'page' : undefined}>Mixer</Link>
          <Link to="/processes" aria-current={path === '/processes' ? 'page' : undefined} aria-label="Processes">
            Processes
            {active && <span className="tabular">{queue.status.overallProgress}%</span>}
            {waiting > 0 && <span title="Waiting">+{waiting}</span>}
            {failed && <span title="Needs attention">!</span>}
          </Link>
        </nav>
      )}
    </div>
  )
}
