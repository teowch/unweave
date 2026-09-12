export const DEFAULT_PRESET = 'htdemucs_6s';

export const SEPARATION_PRESETS = [
    { id: 'vocal_instrumental', label: 'Vocals + instrumental', description: 'A vocal track and a backing track.' },
    { id: 'htdemucs_4s', label: 'Four stems', description: 'Vocals, drums, bass, and other instruments.' },
    { id: 'htdemucs_6s', label: 'Six stems', description: 'Vocals, drums, bass, guitar, piano, and other instruments.' },
];

// Resolve parents before children, preserving the user's order for independent
// modules. Missing or cyclic dependencies make the selection unavailable.
export function resolveModules(ids, modules, completed = []) {
    const registry = new Map(modules.map(module => [module.id, module]));
    const done = new Set(completed);
    const result = new Set();
    const visiting = new Set();
    function visit(id) {
        if (done.has(id) || result.has(id)) return true;
        const module = registry.get(id);
        if (!module || visiting.has(id)) return false;
        visiting.add(id);
        if (module.dependsOn && !visit(module.dependsOn)) return false;
        visiting.delete(id);
        result.add(id);
        return true;
    }
    return [...ids].every(visit) ? [...result] : null;
}

export function toggleModuleSelection(selected, id, modules, completed = []) {
    const next = new Set(selected);
    if (!next.has(id)) return resolveModules([...next, id], modules, completed) ?? [...selected];
    const removed = new Set([id]);
    let changed = true;
    while (changed) {
        changed = false;
        for (const module of modules) {
            if (removed.has(module.dependsOn) && !removed.has(module.id)) {
                removed.add(module.id);
                changed = true;
            }
        }
    }
    return [...next].filter(value => !removed.has(value));
}

export function validateAudioSource(mode, file, url) {
    if (mode === 'file') {
        if (!file) return 'Choose an audio file.';
        if (!/\.(mp3|wav|ogg|flac)$/i.test(file.name)) return 'Choose an MP3, WAV, OGG, or FLAC audio file.';
        if (!file.size) return 'This file is empty. Choose another audio file.';
        return null;
    }
    try {
        const parsed = new URL(url.trim());
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return null;
    } catch { /* Report one actionable validation message below. */ }
    return 'Enter a complete audio or video URL starting with http:// or https://.';
}
