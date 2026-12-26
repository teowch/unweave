import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PRESET, choosePreset, initialPresetStems, resolveModules, separationPreview, toggleModuleSelection, validateAudioSource } from './moduleSelection.js';

const modules = [
    { id: 'htdemucs_6s' }, { id: 'htdemucs_4s' },
    { id: 'vocals' }, { id: 'lead', dependsOn: 'vocals' },
    { id: 'detail', dependsOn: 'lead' }, { id: 'other', dependsOn: 'vocals' },
];

test('default selects only the six-stem model and never substitutes a missing model', () => {
    assert.deepEqual(resolveModules([DEFAULT_PRESET], modules), ['htdemucs_6s']);
    assert.equal(resolveModules([DEFAULT_PRESET], modules.slice(1)), null);
});
test('selecting a dependent adds ancestors once and preserves independent processing order', () => {
    assert.deepEqual(toggleModuleSelection(['htdemucs_4s'], 'detail', modules), ['htdemucs_4s', 'vocals', 'lead', 'detail']);
    assert.deepEqual(resolveModules(['detail', 'other'], modules), ['vocals', 'lead', 'detail', 'other']);
});
test('deselecting a parent removes descendants but keeps independent selections', () => {
    assert.deepEqual(toggleModuleSelection(['htdemucs_6s', 'vocals', 'lead', 'detail', 'other'], 'lead', modules), ['htdemucs_6s', 'vocals', 'other']);
    assert.deepEqual(toggleModuleSelection(['htdemucs_6s', 'vocals', 'lead', 'detail', 'other'], 'vocals', modules), ['htdemucs_6s']);
});
test('additional separation reuses completed dependencies without scheduling them again', () => {
    assert.deepEqual(toggleModuleSelection([], 'detail', modules, ['vocals', 'lead']), ['detail']);
});
test('missing and cyclic dependencies cannot become runnable selections', () => {
    assert.equal(resolveModules(['a'], [{ id: 'a', dependsOn: 'missing' }]), null);
    assert.equal(resolveModules(['a'], [{ id: 'a', dependsOn: 'b' }, { id: 'b', dependsOn: 'a' }]), null);
    assert.deepEqual(toggleModuleSelection(['htdemucs_6s'], 'unknown', modules), ['htdemucs_6s']);
});
test('source validation permits local HTTP audio URLs and rejects unsupported schemes and empty files', () => {
    assert.equal(validateAudioSource('url', null, ' http://127.0.0.1:1234/song.wav '), null);
    assert.equal(validateAudioSource('url', null, 'https://www.youtube.com/watch?v=433S3tuuB94'), null);
    for (const url of ['', 'youtube.com/song', 'file:///song.wav', 'javascript:alert(1)']) assert.ok(validateAudioSource('url', null, url));
    assert.equal(validateAudioSource('file', { name: 'SONG.FLAC', size: 100 }, ''), null);
    assert.ok(validateAudioSource('file', { name: 'song.wav', size: 0 }, ''));
    assert.ok(validateAudioSource('file', { name: 'song.exe', size: 100 }, ''));
});

const catalog = [
    { id: 'htdemucs_6s', outputs: ['Vocals', 'Drums', 'Bass', 'Other', 'Guitar', 'Piano'] },
    { id: 'htdemucs_4s', outputs: ['Vocals', 'Drums', 'Bass', 'Other'] },
    { id: 'vocal_instrumental', outputs: ['Vocals', 'Instrumental'] },
    { id: 'lead_backing', dependsOn: 'vocal_instrumental', outputs: ['Vocals', 'Instrumental'] },
    { id: 'male_female', dependsOn: 'vocal_instrumental', outputs: ['Male', 'Female'] },
    { id: 'male_female_secondary', dependsOn: 'vocal_instrumental', outputs: ['Male', 'Female'] },
];

test('a legacy combination still previews the first split as the mixer preset', () => {
    const plan = ['htdemucs_4s', 'htdemucs_6s'];
    assert.deepEqual(separationPreview(plan, catalog), {
        mixer: ['Vocals', 'Drums', 'Bass', 'Other'],
        count: 10,
        extras: [
            ...['Vocals', 'Drums', 'Bass', 'Other'].map(label => ({ label, versions: 1, alternate: true })),
            { label: 'Guitar', versions: 1, alternate: false },
            { label: 'Piano', versions: 1, alternate: false },
        ],
    });
    assert.deepEqual(plan, ['htdemucs_4s', 'htdemucs_6s']);
});

test('changing the preset preserves vocal extras and deduplicates a promoted preset', () => {
    const selections = ['htdemucs_6s', 'lead_backing'];
    const four = choosePreset(selections, 'htdemucs_4s');
    assert.deepEqual(four, ['htdemucs_4s', 'lead_backing']);
    assert.deepEqual(resolveModules(four, catalog), ['htdemucs_4s', 'vocal_instrumental', 'lead_backing']);
    const vocals = choosePreset(four, 'vocal_instrumental');
    assert.deepEqual(resolveModules(vocals, catalog), ['vocal_instrumental', 'lead_backing']);
    assert.deepEqual(choosePreset([], 'htdemucs_4s'), ['htdemucs_4s']);
});

test('Add song discards alternate model choices from a pending selection', () => {
    const pending = ['htdemucs_6s', 'htdemucs_4s', 'male_female', 'male_female_secondary', 'vocal_instrumental'];
    assert.deepEqual(choosePreset(pending), ['htdemucs_6s', 'male_female', 'vocal_instrumental']);
    assert.deepEqual(choosePreset(pending, 'vocal_instrumental'), ['vocal_instrumental', 'male_female']);
    assert.deepEqual(choosePreset(['htdemucs_4s', 'htdemucs_6s']), ['htdemucs_4s']);
    assert.deepEqual(choosePreset([]), []);
    // Separate more can still request both alternatives using the existing vocal split.
    assert.deepEqual(resolveModules(['htdemucs_4s', 'male_female_secondary'], catalog,
        ['htdemucs_6s', 'vocal_instrumental', 'male_female']), ['htdemucs_4s', 'male_female_secondary']);
});

test('the initial mix follows the first preset even when recovery returns batches out of order', () => {
    const pair = { batch_order: 1, module_id: 'vocal_instrumental',
        output_paths: ['base_instrumental.instrumental.flac', 'base_vocals.vocal.flac'] };
    const six = { batch_order: 2, module_id: 'htdemucs_6s', output_paths: ['vocals_htdemucs_6s.vocal.flac'] };
    assert.deepEqual(initialPresetStems([six, pair]), ['base_vocals.vocal.flac', 'base_instrumental.instrumental.flac']);
    const band = { ...six, batch_order: 1, output_paths: [...six.output_paths, 'drums_htdemucs_6s.drums.flac'] };
    assert.deepEqual(initialPresetStems([{ ...pair, batch_order: 2 }, band]),
        ['base_vocals.vocal.flac', 'drums_htdemucs_6s.drums.flac']);
    assert.equal(initialPresetStems([pair]), null);
    assert.equal(initialPresetStems([]), null);
});

test('adding a six-part split to a four-part preset defaults only drums and bass to six', () => {
    const four = { batch_order: 1, module_id: 'htdemucs_4s', output_paths: [
        'vocals_htdemucs.vocal.flac', 'drums_htdemucs.drums.flac', 'bass_htdemucs.bass.flac', 'other_htdemucs.other.flac',
    ] };
    const six = { batch_order: 2, module_id: 'htdemucs_6s', output_paths: [
        ...four.output_paths.map(path => path.replace('_htdemucs.', '_htdemucs_6s.')),
        'guitar_htdemucs_6s.guitar.flac', 'piano_htdemucs_6s.piano.flac',
    ] };
    assert.deepEqual(initialPresetStems([four, six]), [
        'vocals_htdemucs.vocal.flac', 'drums_htdemucs_6s.drums.flac', 'bass_htdemucs_6s.bass.flac', 'other_htdemucs.other.flac',
    ]);
});

test('the preview shows the vocal pair in the mixer and names the resulting lead and backing parts', () => {
    const plan = resolveModules(['lead_backing'], catalog);
    assert.deepEqual(separationPreview(plan, catalog), {
        mixer: ['Vocals', 'Instrumental'],
        count: 4,
        extras: [
            { label: 'Lead vocals', versions: 1, alternate: false },
            { label: 'Backing vocals', versions: 1, alternate: false },
        ],
    });
});

test('two duet models share one required split and produce two versions per additional part', () => {
    const plan = resolveModules(['male_female', 'male_female_secondary'], catalog);
    assert.deepEqual(separationPreview(plan, catalog), {
        mixer: ['Vocals', 'Instrumental'],
        count: 6,
        extras: [
            { label: 'Male vocals', versions: 2, alternate: false },
            { label: 'Female vocals', versions: 2, alternate: false },
        ],
    });
});
