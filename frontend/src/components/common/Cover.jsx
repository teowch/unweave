import { useState } from 'react'

export default function Cover({ song, className = '' }) {
  const [failed, setFailed] = useState('')
  // Uploaded files are saved with underscores. Keep the same illustration
  // during review, separation and rename, even after a project ID is assigned.
  const key = song.original || song.file?.name || song.name || song.id || ''
  const hash = Array.from(key.replace(/\.[a-z0-9]{2,4}$/i, '').replaceAll('_', ' ')).reduce(
    (n, c) => (n * 31 + c.charCodeAt(0)) >>> 0,
    0,
  )
  const base = location.protocol === 'file:' ? './' : '/'
  const source =
    song.thumbnail && song.thumbnail !== failed ? song.thumbnail : base + 'covers/' + (hash % 7) + '.svg'
  return <img alt="" className={'art ' + className} src={source} onError={() => setFailed(song.thumbnail)} />
}
