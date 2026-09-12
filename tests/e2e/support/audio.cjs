// Generated audio avoids shipping copyrighted music or a large binary fixture.
function makeAudio(seconds = 4) {
  const rate = 44100;
  const frames = rate * seconds;
  const wav = Buffer.alloc(44 + frames * 4);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 4, 28);
  wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i++) {
    const envelope = Math.min(i / 1000, (frames - i) / 1000, 1);
    const sample = Math.round(6000 * envelope * (Math.sin(2 * Math.PI * 220 * i / rate)
      + 0.4 * Math.sin(2 * Math.PI * 440 * i / rate)));
    wav.writeInt16LE(sample, 44 + i * 4);
    wav.writeInt16LE(sample, 46 + i * 4);
  }
  return wav;
}

module.exports = { makeAudio };
