import { useEffect, useState } from 'react'
import { PageHeader } from '../common/Header'
import { RefreshCwIcon } from '../common/Icons'
import './SettingsPage.css'

export default function SettingsPage({ title, back = 'Settings', onBack, load, subject, refreshable, renderActions, children }) {
  const [request, setRequest] = useState(0)
  const [result, setResult] = useState({ loading: true })

  useEffect(() => {
    let current = true
    load().then(
      data => { if (current) setResult(data ? { data } : { failed: true }) },
      () => { if (current) setResult({ failed: true }) },
    )
    return () => { current = false }
  }, [load, request])

  function refresh() {
    setResult(previous => ({ data: previous.data, loading: true }))
    setRequest(value => value + 1)
  }

  return (
    <div className="studio configuring settings-page">
      <PageHeader title={title} back={back} onBack={onBack}>
        {result.data && renderActions?.(result.data)}
        {refreshable && !result.failed && (
          <button className="soft push" onClick={refresh} disabled={result.loading}>
            <RefreshCwIcon size={15} />
            {result.loading && result.data ? 'Refreshing…' : 'Refresh'}
          </button>
        )}
      </PageHeader>
      {result.failed ? (
        <div className="settings-message" role="alert">
          Couldn’t load {subject}.
          <button className="soft" onClick={refresh}>Retry</button>
        </div>
      ) : result.data ? children(result.data) : (
        <p className="settings-message" role="status">Loading {subject}…</p>
      )}
    </div>
  )
}
