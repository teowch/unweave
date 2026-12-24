import { memo, useMemo } from 'react'

export const Wave = memo(function Wave({ values, bars = 320, part = false }) {
  const path = useMemo(() => {
    if (!values?.length) return ''
    const scale = 44 / Math.max(0.01, ...values)
    let d = ''
    for (let i = 0; i < bars; ++i) {
      const start = Math.floor((i * values.length) / bars)
      const end = Math.max(start + 1, Math.floor(((i + 1) * values.length) / bars))
      const height = Math.max(1, Math.round(Math.max(...values.subarray(start, end)) * scale))
      d += 'M' + (i * 3 + 1.5) + ' ' + (50 - height) + 'v' + height * 2
    }
    return d
  }, [values, bars])
  return (
    <svg
      className={'wave-shape' + (part ? ' stem-shape' : '')}
      viewBox={'0 0 ' + bars * 3 + ' 100'}
      preserveAspectRatio="none"
      fill="none"
      strokeWidth="1.9"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={path} stroke="var(--wave)" />
      <path className="played" d={path} stroke="var(--tone,var(--ac))" />
    </svg>
  )
})
