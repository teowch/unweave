const ORDER = ['vocal', 'drums', 'bass', 'guitar', 'piano', 'instrumental', 'other'];
const LABELS = { vocal: 'Vocals', drums: 'Drums', bass: 'Bass', guitar: 'Guitar', piano: 'Piano', instrumental: 'Instrumental', other: 'Other' };
const COLORS = { vocal: '#b6a2f5', drums: '#dfa783', bass: '#92b6e0', guitar: '#d1b978', piano: '#99c5ae', instrumental: '#92b6e0', other: '#b8afc5' };

export function stemInfo(filename) {
    const parts = filename.split('.');
    const type = parts.at(-2);
    const base = parts[0];
    let label = LABELS[type] || base.replaceAll('_', ' ');
    if (/^(lead|backing|male|female)_/.test(base)) {
        label = base.replace(/_secondary$/, '_vocals').replaceAll('_', ' ').replace(/^./, char => char.toUpperCase());
    }
    return { label, type, color: COLORS[type] || '#b8afc5', detail: filename };
}

export function sortPartLabels(labels) {
    const ordered = ORDER.map(type => LABELS[type]);
    const rank = label => ordered.includes(label) ? ordered.indexOf(label) : ordered.length;
    return [...labels].sort((a, b) => rank(a) - rank(b));
}

export function sortStems(stems) {
    return [...stems].sort((a, b) => {
        const rank = name => { const i = ORDER.indexOf(stemInfo(name).type); return i < 0 ? 99 : i; };
        return rank(a) - rank(b) || a.localeCompare(b);
    });
}

// Only group known output naming contracts. Unrecognized results stay individual
// so alternative models are never automatically layered over the same instrument.
export function outputSets(stems) {
    const sets = [];
    for (const [id, label, suffix] of [['htdemucs_6s', 'Six stems', 'htdemucs_6s'], ['htdemucs_4s', 'Four stems', 'htdemucs']]) {
        const files = stems.filter(name => name.includes(`_${suffix}.`));
        if (files.length) sets.push({ id, label, stems: sortStems(files) });
    }
    const pair = stems.filter(name => /^(base_vocals\.vocal|base_instrumental\.instrumental)\./.test(name));
    if (pair.length) sets.push({ id: 'vocal_instrumental', label: 'Vocals + instrumental', stems: sortStems(pair) });
    const grouped = new Set(sets.flatMap(set => set.stems));
    for (const stem of stems.filter(name => !grouped.has(name))) {
        sets.push({ id: stem, label: `${stemInfo(stem).label} · ${stem.split('.')[0]}`, stems: [stem] });
    }
    return sets;
}

export function mixVolumes(activeIds, states, master, original, comparing) {
    const solo = activeIds.some(id => states[id]?.solo);
    const volumes = {};
    for (const id of activeIds) {
        const state = states[id] || {};
        volumes[id] = comparing || state.muted || (solo && !state.solo) ? 0 : (state.vol ?? 1) * master;
    }
    if (original) volumes[original] = comparing ? master : 0;
    return volumes;
}

export function formatProjectDate(value) {
    if (!value) return 'Date unavailable';
    const text = String(value);
    const normalized = /^\d{14}$/.test(text)
        ? `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}T${text.slice(8, 10)}:${text.slice(10, 12)}:${text.slice(12, 14)}`
        : text;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? 'Date unavailable'
        : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
