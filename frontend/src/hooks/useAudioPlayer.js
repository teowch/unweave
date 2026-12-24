import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { clamp } from '../services/studio'

// A single media clock drives all needles, seeks and loops. Keep muted tracks
// running so switching between the original and a solo needs no new load.
export function useAudioPlayer({ initial, inputs, levels, pans, speed, loop, onPosition, suspended }) {
  const media = useRef(new Map())
  const context = useRef(null)
  const [position, setPosition] = useState(initial)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const [lengths, setLengths] = useState({})
  const clock = useRef(initial)
  const duration = Math.max(0, ...Object.values(lengths))
  const ready = inputs.length > 0 && inputs.every((id) => lengths[id] > 0)
  const last = useRef({})

  function pause() {
    for (const { el } of media.current.values()) el.pause()
    setPlaying(false)
  }
  function seek(t) {
    const time = clamp(t, 0, duration)
    clock.current = time
    for (const { el } of media.current.values()) {
      if (el.readyState) el.currentTime = Math.min(el.duration, time)
    }
    setPosition(time)
  }
  function play() {
    if (!ready) return
    setError('')
    if (clock.current >= duration || (loop && (clock.current < loop[0] || clock.current >= loop[1])))
      seek(loop?.[0] || 0)
    const ctx = (context.current ||= new AudioContext())
    const requests = [ctx.resume()]
    for (const [id, entry] of media.current) {
      const { el } = entry
      if (!el.readyState) continue
      if (!entry.pan) {
        entry.node = ctx.createMediaElementSource(el)
        entry.pan = ctx.createStereoPanner()
        entry.node.connect(entry.pan).connect(ctx.destination)
      }
      entry.pan.pan.value = pans[id] || 0
      el.volume = levels[id] || 0
      el.playbackRate = speed
      el.preservesPitch = true
      const target = Math.min(el.duration, clock.current)
      if (Math.abs(el.currentTime - target) > 0.005) el.currentTime = target
      if (el.currentTime < el.duration) requests.push(el.play())
    }
    setPlaying(true)
    Promise.all(requests).catch((e) => {
      if (e.name !== 'AbortError') {
        pause()
        setError('Playback failed. Reopen the song to retry.')
      }
    })
  }
  const register = useCallback((id, el) => {
    const existing = media.current.get(id)
    if (!el) {
      existing?.el.pause()
      existing?.node?.disconnect()
      existing?.pan?.disconnect()
      media.current.delete(id)
    } else if (!existing) {
      el.volume = 0
      media.current.set(id, { el })
    }
  }, [])
  function loaded(id, el) {
    if (!Number.isFinite(el.duration)) return
    el.currentTime = Math.min(el.duration, clock.current)
    setLengths((old) => ({ ...old, [id]: el.duration }))
    if (playing) play()
  }

  useLayoutEffect(() => {
    last.current = { loop, speed, duration, onPosition, seek, pause }
    for (const [id, { el, pan }] of media.current) {
      const vol = levels[id] || 0
      if (el.volume !== vol) el.volume = clamp(vol, 0, 1)
      if (el.playbackRate !== speed) el.playbackRate = speed
      if (pan && pan.pan.value !== (pans[id] || 0)) pan.pan.value = pans[id] || 0
    }
  })
  useEffect(() => {
    return () => {
      void context.current?.close()
      context.current = null
    }
  }, [])
  useEffect(() => {
    if (!playing) return
    if (suspended) {
      last.current.pause()
      return
    }
    let previous = 0
    const tick = () => {
      const { loop, duration, seek, pause, onPosition } = last.current
      const elements = [...media.current.values()].map((v) => v.el).filter((el) => el.readyState)
      const leader = elements.filter(el => !el.seeking && Number.isFinite(el.duration)).reduce(
        (longest, el) => (!longest || el.duration > longest.duration ? el : longest),
        null,
      )
      if (!leader) return
      const t = leader.currentTime
      if (loop && (t >= loop[1] || leader.ended || t < loop[0] - 0.03)) {
        seek(loop[0])
        for (const el of elements) if (el.paused) el.play().catch(() => {})
        return
      }
      if (leader.ended || t >= duration) {
        pause()
        seek(duration)
        return
      }
      if (performance.now() - previous > 500) {
        for (const el of elements) {
          if (!el.seeking && t < el.duration && Math.abs(el.currentTime - t) > 0.055) el.currentTime = t
        }
        previous = performance.now()
      }
      clock.current = t
      setPosition(t)
      onPosition(t)
    }
    const timer = setInterval(tick, 25)
    return () => clearInterval(timer)
  }, [playing, suspended])
  return {
    playing,
    position,
    duration,
    ready,
    seek,
    pause,
    toggle: playing ? pause : play,
    register,
    loaded,
    error,
    setError,
  }
}
