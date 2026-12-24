import { useEffect, useState } from 'react'
import { downloadStem, getWaveform, isElectron, getStemAudioUrl } from '../services/api'
import { envelope } from '../services/wave'

export function useProjectData(track, onConsistencyIssue) {
  const [audioUrls, setAudioUrls] = useState({})
  const [peaks, setPeaks] = useState({})
  const [failed, setFailed] = useState([])
  useEffect(() => {
    const files = [...track.stems, ...(track.original ? [track.original] : [])]
    const owned = []
    let closed = false
    let repairing = false
    function check(error) {
      if (!closed && !repairing && [409, 423].includes(error.response?.status)) {
        repairing = true
        onConsistencyIssue(error.response.data?.message)
      }
    }
    async function load() {
      const waves = await Promise.all(
        files.map(async (id) => {
          try {
            return [id, envelope(await getWaveform(track.id, id))]
          } catch (error) {
            check(error)
            return [id, null]
          }
        }),
      )
      if (!closed) setPeaks(Object.fromEntries(waves))
    }
    async function sources() {
      for (const file of files) {
        if (closed || repairing) return
        try {
          let url = getStemAudioUrl(track.id, file)
          if (!isElectron) {
            const blob = await downloadStem(track.id, file)
            if (closed) return
            url = URL.createObjectURL(blob)
            owned.push(url)
          }
          setAudioUrls((previous) => ({ ...previous, [file]: url }))
        } catch (error) {
          check(error)
          if (!closed) setFailed((previous) => [...previous, file])
        }
      }
    }
    load()
    sources()
    return () => {
      closed = true
      owned.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [track, onConsistencyIssue])
  return { audioUrls, peaks, failed }
}
