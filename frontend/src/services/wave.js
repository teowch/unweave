// Peak arrays are interleaved min/max pairs for each channel. Re-bin to
// a common timeline before combining envelopes from different parts.
export function envelope(data, count = 600) {
  const result = new Float32Array(count)
  for (const channel of data?.peaks || []) {
    for (let i = 0; i < channel.length; i += 2) {
      const k = Math.floor((i / channel.length) * count)
      result[k] = Math.max(result[k], Math.abs(channel[i]), Math.abs(channel[i + 1] || 0))
    }
  }
  return result
}

export function combined(peaks, levels) {
  const sum = new Float32Array(600)
  for (const [name, gain] of Object.entries(levels)) {
    if (!gain || !peaks[name]) continue
    peaks[name].forEach((value, i) => {
      sum[i] += gain * value
    })
  }
  return sum
}
