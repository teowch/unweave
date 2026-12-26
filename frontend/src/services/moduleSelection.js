import { sortPartLabels, sortStems } from './listening.js';
import { resolveMix } from './parts.js';

export const DEFAULT_PRESET = 'htdemucs_6s';

export const SEPARATION_PRESETS = [DEFAULT_PRESET, 'htdemucs_4s', 'vocal_instrumental'];
// Alternate models stay in Separate more. Imports offer one way to get each extra part.
export const IMPORT_EXTRAS = ['lead_backing', 'male_female', 'vocal_instrumental'];

// Only explicit extras carry over. resolveModules adds prerequisites back as needed.
export function choosePreset(selection, preset = selection[0]) {
    if (!preset) return [];
    return [preset, ...selection.slice(1).filter(id => id !== preset && IMPORT_EXTRAS.includes(id))];
}

// Recovered jobs retain batch order. The first preset is the user's mixer
// choice even if another pass produces a more detailed set of instruments.
export function initialPresetStems(batches = []) {
    const presets = batches.filter(batch => SEPARATION_PRESETS.includes(batch.module_id));
    if (presets.length < 2) return null;
    const primary = presets.find(batch => batch.batch_order === 1);
    if (!primary?.output_paths?.length) return null;
    const available = presets.flatMap(batch => batch.output_paths || []);
    return resolveMix(available, { ids: sortStems(primary.output_paths) }).ids;
}

function outputLabels(module) {
    // The catalog reports the names of the model's output channels. For
    // vocal splits those differ from the names of the resulting parts.
    if (module.id === 'lead_backing') return ['Lead vocals', 'Backing vocals'];
    if (['male_female', 'male_female_secondary'].includes(module.id)) return ['Male vocals', 'Female vocals'];
    return module.outputs || [];
}

export function separationPreview(plan, modules) {
    const [primary] = plan;
    const mixer = [];
    const extras = new Map();
    let count = 0;
    for (const id of plan) {
        const item = modules.find(module => module.id === id);
        if (!item) continue;
        const labels = outputLabels(item);
        count += labels.length;
        if (id === primary) mixer.push(...labels);
        else for (const label of labels) extras.set(label, (extras.get(label) || 0) + 1);
    }
    return {
        mixer: sortPartLabels(mixer),
        count,
        extras: Array.from(extras, ([label, versions]) => ({
            label, versions, alternate: mixer.includes(label),
        })),
    };
}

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
