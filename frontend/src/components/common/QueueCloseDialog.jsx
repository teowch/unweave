import { useLayoutEffect, useRef } from 'react'

// Mounted only while closing the desktop window could interrupt a request.
export default function QueueCloseDialog({ active, waiting }) {
  const dialog = useRef(null)
  useLayoutEffect(() => {
    const node = dialog.current
    const unsubscribe = window.electronAPI.onQueueClose(() => {
      if (!node.open) node.showModal()
    })
    return () => {
      unsubscribe()
      node.close()
    }
  }, [])

  function keepOpen() {
    dialog.current.close()
    window.electronAPI.respondToQueueClose(false)
  }

  return (
    <dialog ref={dialog} className="edit-panel" role="alertdialog" aria-labelledby="quit-title"
      aria-describedby="quit-message" onCancel={keepOpen} onKeyDown={(event) => event.stopPropagation()}>
      <h3 id="quit-title">Quit Unweave?</h3>
      <p id="quit-message" aria-live="polite">
        {active && 'Quitting will interrupt the current separation.'}
        {active && waiting > 0 && <br />}
        {waiting > 0 && <>You’ll lose {waiting} queued {waiting === 1 ? 'request' : 'requests'}.</>}
      </p>
      <div className="actions flex">
        <button type="button" className="soft" autoFocus onClick={keepOpen}>Keep open</button>
        <button type="button" className="danger" onClick={() => window.electronAPI.respondToQueueClose(true)}>
          Quit now
        </button>
      </div>
    </dialog>
  )
}
