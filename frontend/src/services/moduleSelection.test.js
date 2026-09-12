import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PRESET, resolveModules, toggleModuleSelection, validateAudioSource } from './moduleSelection.js';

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
