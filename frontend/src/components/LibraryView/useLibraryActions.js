import { useCallback, useRef, useState, useEffect } from 'react'
import { useContextMenu } from '../ContextMenu/useContextMenu'

export function useLibraryActions() {
  const { openMenu, closeMenu, triggerId } = useContextMenu()
  const press = useRef(null)
  const held = useRef(false)
  const [songMenu, setSongMenu] = useState(null)
  const closeSongMenu = useCallback(() => setSongMenu(null), [])
  const [input, setInput] = useState(() => (matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'))
  function cancel() {
    clearTimeout(press.current?.timer)
    press.current = null
  }
  useEffect(() => () => cancel(), [])

  const actions = (open, show, id) => ({
    'aria-keyshortcuts': 'Shift+F10',
    ...(id ? { id, 'aria-expanded': triggerId === id } : { 'aria-describedby': 'song-hint' }),
    onFocus: (e) => {
      if (e.target.matches(':focus-visible')) setInput('keyboard')
    },
    onClick: (e) => {
      if (held.current && e.detail) {
        held.current = false
        return
      }
      if (id && triggerId === id) closeMenu()
      open(e)
    },
    onKeyDown: (e) => {
      if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
        e.preventDefault()
        const rect = e.currentTarget.getBoundingClientRect()
        show(rect.left + 20, rect.top + 30, e.currentTarget)
      }
    },
    onContextMenu: (e) => {
      e.preventDefault()
      if (held.current) return
      held.current = !!press.current
      cancel()
      show(e.clientX, e.clientY, e.currentTarget)
    },
    onPointerDown: (e) => {
      cancel()
      held.current = false
      if (e.pointerType !== 'touch' || !e.isPrimary) return
      const { clientX: x, clientY: y, currentTarget: trigger } = e
      press.current = {
        x,
        y,
        timer: setTimeout(() => {
          held.current = true
          if (trigger.isConnected) show(x, y + 10, trigger)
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
  const collectionHandlers = (open, items, id) =>
    actions(open, (x, y, trigger) => openMenu(x, y, items(), { trigger }), id)
  // Keep only the target here. Memberships are read from the current library on each render.
  const songHandlers = (open, song, ids) => actions(open, (x, y) => setSongMenu({ song, ids, x, y }))
  return { input, setInput, collectionHandlers, songHandlers, songMenu, closeSongMenu }
}
