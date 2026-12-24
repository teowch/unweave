"""Stream local stems in blocks. Export effects match the player's StereoPannerNode."""
from contextlib import ExitStack
from math import cos, isfinite, pi, sin
from pathlib import Path
from tempfile import SpooledTemporaryFile
from zipfile import ZipFile

import numpy as np
import soundfile as sf


def number(value, low, high):
    if type(value) not in (int, float) or not low <= value <= high or not isfinite(value):
        raise ValueError("Invalid mix value")
    return value


def stereo(data, pan):
    if data.shape[1] == 1:
        angle = (pan + 1) * pi / 4
        return data * np.array([cos(angle), sin(angle)], dtype='float32')
    left, right = data[:, 0], data[:, 1]
    angle = abs(pan) * pi / 2
    if pan < 0:
        return np.column_stack((left + right * sin(angle), right * cos(angle)))
    return np.column_stack((left * cos(angle), right + left * sin(angle)))


def frames(audio, interval):
    if interval is None:
        return 0, audio.frames
    if not isinstance(interval, list) or len(interval) != 2:
        raise ValueError("Invalid loop")
    start, end = (round(number(t, 0, audio.frames / audio.samplerate + 0.1) * audio.samplerate)
                  for t in interval)
    end = min(end, audio.frames)
    if start >= end:
        raise ValueError("Empty loop")
    return start, end


def write_mix(stream, parts, interval, resolve):
    with ExitStack() as stack:
        channels = []
        for part in parts:
            source = stack.enter_context(sf.SoundFile(resolve(part['name'])))
            start, end = frames(source, interval)
            source.seek(start)
            channels.append((source, number(part.get('gain'), 0, 1), number(part.get('pan'), -1, 1), end - start))
        rate = channels[0][0].samplerate
        if any(src.samplerate != rate or src.channels > 2 for src, *_ in channels):
            raise ValueError("Incompatible parts")
        total = max(count for *_, count in channels)
        with sf.SoundFile(stream, 'w', samplerate=rate, channels=2, format='WAV', subtype='PCM_24') as output:
            for offset in range(0, total, 32768):
                mix = np.zeros((min(32768, total - offset), 2), dtype='float32')
                for source, gain, pan, count in channels:
                    if offset < count:
                        data = source.read(min(len(mix), count - offset), dtype='float32', always_2d=True)
                        mix[:len(data)] += stereo(data, pan) * gain
                output.write(mix)


def write_parts(stream, parts, interval, resolve):
    with ZipFile(stream, 'w') as archive:
        for part in parts:
            with sf.SoundFile(resolve(part['name'])) as source:
                start, end = frames(source, interval)
                source.seek(start)
                with SpooledTemporaryFile(max_size=8 << 20) as wav:
                    with sf.SoundFile(wav, 'w', samplerate=source.samplerate, channels=source.channels,
                                      format='WAV', subtype='PCM_24') as output:
                        for offset in range(start, end, 32768):
                            output.write(source.read(min(end - offset, 32768), dtype='float32'))
                    wav.seek(0)
                    with archive.open(Path(part['name']).stem + '.wav', 'w') as dest:
                        while block := wav.read(65536):
                            dest.write(block)


def render_export(payload, available, resolve):
    if not isinstance(payload, dict) or payload.get('kind') not in ('wav', 'zip'):
        raise ValueError("Invalid export")
    parts = payload.get('parts')
    if not isinstance(parts, list) or not parts or len(parts) > len(available):
        raise ValueError("Invalid selection")
    names = [item.get('name') for item in parts if isinstance(item, dict)]
    if len(names) != len(parts) or any(name not in available for name in names) or len(set(names)) != len(names):
        raise ValueError("Only unique stems from this song can be exported")
    stream = SpooledTemporaryFile(max_size=8 << 20)
    try:
        writer = write_mix if payload['kind'] == 'wav' else write_parts
        writer(stream, parts, payload.get('range'), resolve)
        stream.seek(0)
        return stream, payload['kind']
    except Exception:
        stream.close()
        raise
