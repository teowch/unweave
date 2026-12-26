const paths = {
  copy: 'M9 9h11v12H9zM5 15H3V3h11v2',
  heart: 'M20.4 5.2a5.5 5.5 0 0 0-7.8 0l-.6.7-.6-.7a5.5 5.5 0 1 0-7.8 7.8L12 21l8.4-8a5.5 5.5 0 0 0 0-7.8Z',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  sort: 'M3 5h11M3 10h8M3 15h5M17 8v12m-4-4 4 4 4-4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
  select: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM7.5 12l3 3 6-6',
  pencil: 'M14.7 5.3 18 2a1.5 1.5 0 0 1 2 0l2 2a1.5 1.5 0 0 1 0 2L7.1 20.9 2 22l1.1-5.1Z M14.7 5.3l4 4',
  trash: 'M3 6h18M9 6V3h6v3M5.5 6l1.1 14a1.5 1.5 0 0 0 1.5 1.3h7.8a1.5 1.5 0 0 0 1.5-1.3L18.5 6M10 10v7m4-7v7',
  add: 'M12 5v14M5 12h14',
  link: 'M10 13.5a4.5 4.5 0 0 0 6.5 0l3.4-3.4a4.5 4.5 0 0 0-6.4-6.4l-2.1 2.1m2.6 4.7a4.5 4.5 0 0 0-6.5 0l-3.4 3.4a4.5 4.5 0 0 0 6.4 6.4l2.1-2.1',
  music:
    'M9 17V5l11-2v12M9 9l11-2M9 17a3.2 2.8 0 1 1-6.4 0 3.2 2.8 0 1 1 6.4 0ZM20 15a3.2 2.8 0 1 1-6.4 0 3.2 2.8 0 1 1 6.4 0Z',
  separate: 'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  restart: 'M4 4v6h6M4 10a8.5 8.5 0 1 1 .5 6',
  undo: 'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
  back: 'M20 12H4m7-7-7 7 7 7',
  pointUp: 'M21 19h-5a9 9 0 0 1-9-9V4M2 9l5-5 5 5',
  guide: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14',
  right: 'M9 5l7 7-7 7',
  download: 'M12 3v12m-5-5 5 5 5-5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  export: 'M12 15V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  play: 'M6 4.6Q6 2.8 7.7 3.7L20 11.1Q21.5 12 20 12.9L7.7 20.3Q6 21.2 6 19.4Z',
  processNext: 'M4.5 5.4a.9.9 0 0 1 1.4-.75l9.5 6.6a.9.9 0 0 1 0 1.5l-9.5 6.6a.9.9 0 0 1-1.4-.75Z M19.5 4.5v15',
  grip: 'M8.5 5h.1m6.9 0h.1M8.5 12h.1m6.9 0h.1M8.5 19h.1m6.9 0h.1',
  pause: 'M5 4h5v16H5zM14 4h5v16h-5z',
  start: 'M5 5v14M19 5l-10 7 10 7Z',
  loop: 'M4 11V9a3 3 0 0 1 3-3h13l-3-3m0 6 3-3M20 13v2a3 3 0 0 1-3 3H4l3 3m0-6-3 3',
  rewind: 'M4.1 8A9 9 0 1 1 3 13M4 3v5h5M14 9h-4v3h2a2 2 0 0 1 0 4h-2',
  sound: 'M3 9h4l5-4v14l-5-4H3ZM16 9a4.5 4.5 0 0 1 0 6M19 5.5a9 9 0 0 1 0 13',
  off: 'M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5',
  close: 'M6 6l12 12M6 18 18 6',
  phones:
    'M3 15v-3a9 9 0 0 1 18 0v3M5 13h2a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2ZM19 13h-2a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2Z',
  Vocals: 'M8 6a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0ZM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-3 0h6',
  Guitar:
    'M14 9l6-6 1 1-6 6m-2-1c-2-2-4-1-5 1l-.5 2C3 12 1 16 4 20s8 1 8-3.5l2-.5c2-1 3-3 1-5m-6 3a1 1 0 1 0 2 0 1 1 0 1 0-2 0M6 17l1 1m11-14 2 2',
  Bass: 'M2 12h3l2-7 4 15 3-16 3 12 2-4h3',
  Piano: 'M3 5h18v14H3ZM7 5v8m2-8v8m6-8v8m2-8v8M8 13v6m8-6v6',
  Drums: 'M3 10c0-4 18-4 18 0s-18 4-18 0Zm0 0v7c0 4 18 4 18 0v-7M4 2l6 7m10-7-6 7M5 13l3 6 4-6 4 6 3-6',
  Other: 'M11 4c1 6 2 7 8 8-6 1-7 2-8 8-1-6-2-7-8-8 6-1 7-2 8-8ZM19 2v5m-2.5-2.5h5M4 18v4m-2-2h4',
  check: 'M5 12l4 4L19 6',
  minus: 'M5 12h14',
  speed: 'M3.4 18a10 10 0 1 1 17.2 0zM12 14l5-7M5 11l1.5.5M11 6V4',
  down: 'M6 9l6 6 6-6',
  controls: 'M5 4v7m0 5v4M12 4v2m0 5v9m7-16v10m0 5v1M2 13h6m1-5h6m1 8h6',
  settings:
    'M10 2l-.7 2.3-2.1 1.2-2.4-.6-2.1 3.6 1.7 1.8v3.4l-1.7 1.8 2.1 3.6 2.4-.6 2.1 1.2.7 2.3h4l.7-2.3 2.1-1.2 2.4.6 2.1-3.6-1.7-1.8v-3.4l1.7-1.8-2.1-3.6-2.4.6-2.1-1.2L14 2ZM15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0Z',
}

export default function Icon({ name, size = 17, label }) {
  const solid = name === 'play' || name === 'pause'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden={!label}
      aria-label={label}
      role={label ? 'img' : undefined}
      stroke="currentColor"
      fill={solid ? 'currentColor' : 'none'}
      strokeWidth={solid ? 0 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name] || paths.music} />
    </svg>
  )
}
