// An original four-bar sample, generated only when "Use demo" is clicked.
// The resulting PCM file takes the same separation path as any local upload.
export function makeDemo() {
  const rate = 44100
  const frames = rate * 16
  const bytes = new ArrayBuffer(44 + frames * 2)
  const header = new DataView(bytes)
  const text = (offset, value) => [...value].forEach((ch, i) => header.setUint8(offset + i, ch.charCodeAt(0)))
  text(0, 'RIFF')
  header.setUint32(4, bytes.byteLength - 8, true)
  text(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 1, true)
  header.setUint32(24, rate, true)
  header.setUint32(28, rate * 2, true)
  header.setUint16(32, 2, true)
  header.setUint16(34, 16, true)
  text(36, 'data')
  header.setUint32(40, frames * 2, true)
  const chords = [
    [130.81, 164.81, 196, 246.94],
    [110, 130.81, 164.81, 196],
    [87.31, 110, 130.81, 164.81],
    [98, 123.47, 146.83, 174.61],
  ]
  const wave = (t) => Math.sin(2 * Math.PI * t)
  for (let i = 0; i < frames; i++) {
    const t = i / rate,
      beat = t % 0.5,
      step = t % 0.25,
      chord = chords[Math.floor(t / 2) % 4]
    const note = chord[[0, 2, 3, 1, 2, 3, 2, 1][Math.floor(t * 4) % 8]]
    const keys = wave(note * 2 * step) * Math.exp(-9 * step) * Math.min(1, step * 120)
    const bass = wave(chord[0] * 0.5 * beat) * Math.exp(-4 * beat)
    const kick = wave(beat * 52 + 2 * (1 - Math.exp(-50 * beat))) * Math.exp(-14 * beat)
    const hat = (Math.random() - 0.5) * Math.exp(-70 * step)
    header.setInt16(
      44 + 2 * i,
      (keys * 7500 + bass * 9000 + kick * 12000 + hat * 5500) * Math.min(1, 16 - t),
      true,
    )
  }
  return new File([bytes], 'Night Drive.wav', { type: 'audio/wav' })
}
