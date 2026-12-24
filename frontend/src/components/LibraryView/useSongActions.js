import { useRef, useState, useEffect } from 'react'
import { useContextMenu } from '../ContextMenu/useContextMenu'

export function useSongActions(onEdit) {
  const { openMenu } = useContextMenu()
  const press = useRef(null)
  const held = useRef(false)
  const [input, setInput] = useState(() => (matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'))
  function cancel() {
    clearTimeout(press.current?.timer)
    press.current = null
  }
  useEffect(() => () => cancel(), [])

  function show(song, x, y) {
    openMenu(x, y, [
      { label: 'Rename', onClick: () => onEdit({ song, action: 'rename' }) },
      { separator: true },
      { label: 'Delete', danger: true, onClick: () => onEdit({ song, action: 'delete' }) },
    ])
  }
  const handlers = (song, open) => ({
    'aria-keyshortcuts': 'Shift+F10',
    'aria-describedby': 'song-hint',
    onFocus: (e) => {
      if (e.target.matches(':focus-visible')) setInput('keyboard')
    },
    onClick: (e) => {
      if (held.current && e.detail) {
        held.current = false
        return
      }
      open()
    },
    onKeyDown: (e) => {
      if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
        e.preventDefault()
        const rect = e.currentTarget.getBoundingClientRect()
        show(song, rect.left + 20, rect.top + 30)
      }
    },
    onContextMenu: (e) => {
      e.preventDefault()
      if (held.current) return
      held.current = !!press.current
      cancel()
      show(song, e.clientX, e.clientY)
    },
    onPointerDown: (e) => {
      cancel()
      held.current = false
      if (e.pointerType !== 'touch' || !e.isPrimary) return
      const { clientX: x, clientY: y } = e
      press.current = {
        x,
        y,
        timer: setTimeout(() => {
          held.current = true
          show(song, x, y + 10)
        }, 520),
      }
    },
    onPointerMove: (e) => {
      const hold = press.current
      if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) cancel()
    },
    onPointerCancel: cancel,
    onPointerUp: cancel,
  })
  return { input, setInput, handlers }
}
