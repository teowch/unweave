import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outputSets, mixVolumes, formatProjectDate } from './listening.js';

test('defaults to a coherent output set without layering alternative vocals', () => {
    const sets = outputSets(['lead_vocals.vocal.flac', 'base_vocals.vocal.flac',
        'vocals_htdemucs_6s.vocal.flac', 'bass_htdemucs_6s.bass.flac', 'base_instrumental.instrumental.flac']);
    assert.deepEqual(sets[0].stems, ['vocals_htdemucs_6s.vocal.flac', 'bass_htdemucs_6s.bass.flac']);
    assert.equal(sets[1].stems.length, 2);
    assert.deepEqual(sets[2].stems, ['lead_vocals.vocal.flac']);
    assert.deepEqual(outputSets([]), []);
});

test('comparison exclusively plays original and preserves mute, solo and gain', () => {
    const states = { vocal: { vol: 0.8, muted: true, solo: true }, bass: { vol: 0.6 } };
    const before = structuredClone(states);
    assert.deepEqual(mixVolumes(['vocal', 'bass'], states, 0.5, 'original', true), { vocal: 0, bass: 0, original: 0.5 });
    assert.deepEqual(mixVolumes(['vocal', 'bass'], states, 0.5, 'original', false), { vocal: 0, bass: 0, original: 0 });
    assert.deepEqual(mixVolumes(['bass'], states, 0.5, 'original', false), { bass: 0.3, original: 0 });
    assert.deepEqual(states, before);
});

test('four-stem results use the backend htdemucs naming contract', () => {
    const files = ['vocals_htdemucs.vocal.flac', 'drums_htdemucs.drums.flac', 'bass_htdemucs.bass.flac', 'other_htdemucs.other.flac'];
    assert.deepEqual(outputSets(files), [{ id: 'htdemucs_4s', label: 'Four stems', stems: files }]);
});

test('library dates handle legacy compact timestamps and missing values', () => {
    assert.notEqual(formatProjectDate('20260122173458'), 'Date unavailable');
    assert.equal(formatProjectDate('not a date'), 'Date unavailable');
    assert.equal(formatProjectDate(null), 'Date unavailable');
});
