const test = require('node:test');
const assert = require('node:assert/strict');
const { selectNvidia } = require('../electron/gpu-detect');
const lock = require('../backend/engine-win32-x64.json');
const { build } = require('../electron/package.json');

test('choose the largest supported NVIDIA device and pass its stable UUID', () => {
    const { card } = selectNvidia([
        'GPU-a, Old, 617.42, 6.1, 23900',
        'GPU-b, GeForce RTX 5070, 617.42, 12.0, 12227',
        'GPU-c, Other, 582.12, 8.6, 8024',
    ].join('\r\n'));
    assert.equal(card.uuid, 'GPU-b');
});

test('unsupported or unreadable GPUs do not trigger a large download', () => {
    for (const row of ['', 'failure', 'GPU-a, Old, 614.12, 6.1, 8000', 'GPU-c, GPU, 545.12, 8.6, 8000']) {
        const result = selectNvidia(row);
        assert(!result.card);
        assert(result.note);
    }
});

test('CPU and CUDA are mutually exclusive, hash-locked and independent of model files', () => {
    for (const device of ['cpu', 'cuda']) {
        const files = [...lock.common, ...lock[device]];
        const names = new Set();
        for (const file of files) {
            assert.match(file.url, /^https:\/\/(files\.pythonhosted\.org|download(-r2)?\.pytorch\.org|github\.com)\//);
            assert.match(file.sha256, /^[a-f0-9]{64}$/);
            assert(file.size > 0 && file.unpacked > 0);
            const name = file.url.split('/').pop().split('-')[0];
            assert(!names.has(name), name);
            names.add(name);
        }
        assert.equal(lock[device].length, 3);
        assert(lock[device].every(file => file.url.includes(device === 'cpu' ? '/cpu/' : '/cu128/')));
        for (const key of ['torch', 'torchvision', 'torchaudio', 'onnxruntime', 'ffmpeg', 'audio_separator', 'librosa']) {
            assert(names.has(key), key);
        }
        assert(!names.has('onnxruntime_gpu'));
    }
});

test('installer sources exclude developer runtimes and user media', () => {
    assert(!build.files.includes('**/*'));
    assert(!build.extraResources.some(entry => entry.from.includes('resources/python')));
    const backend = build.extraResources.find(entry => entry.to === 'backend');
    assert(backend.filter.every(item => item.endsWith('.py') || item.endsWith('.json')));
    assert(build.win.extraResources[0].filter.includes('!Lib/site-packages/**/*'));
});
