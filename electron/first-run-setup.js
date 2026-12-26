const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createInterface } = require('node:readline');
const { paths, isDev } = require('./config');
const { detectGpu } = require('./gpu-detect');
const sidecar = require('./sidecar');

const native = !isDev && process.platform !== 'win32';
const lock = fs.readFileSync(path.join(paths.backendCwd, native ? 'native.json' : 'engine-win32-x64.json'));
const packages = JSON.parse(lock);
const version = createHash('sha256').update(lock).digest('hex').slice(0, 16);
const folder = path.join(paths.engines, version);
const marker = path.join(folder, 'active.json');
let current;
let error;
let installer;
let running;
let installingDevice;
let startup;
let onCrash;

function choice(device, name) {
    if (native) return { device, name, bytes: 0 };
    const pending = ['common', device].filter(key => !fs.existsSync(path.join(folder, key)));
    const files = pending.flatMap(key => packages[key]);
    const bytes = files.reduce((total, file) => total + file.size, 0);
    const space = files.reduce((total, file) => total + file.unpacked, bytes + 512000000);
    return { device, name, bytes, space };
}

function crashed() {
    current = null;
    error = 'The audio engine stopped unexpectedly. Restart it here or choose another device.';
    onCrash();
}

async function initialize(reload) {
    onCrash = reload;
    if (isDev) return;
    await sidecar.reservePort();
    if (!fs.existsSync(marker)) return;
    // Let the window paint while native modules load. Never unlock on a stale marker.
    startup = (async () => {
        try {
            const saved = JSON.parse(fs.readFileSync(marker, 'utf8'));
            if (!['cpu', native ? packages.provider : 'cuda'].includes(saved.device)) throw new Error('Invalid engine configuration.');
            await sidecar.startBackend(saved.device, saved.uuid, crashed);
            current = saved;
        } catch (err) { error = err.message; }
    })();
}

async function hardware() {
    if (!native) return detectGpu();
    if (packages.provider === 'mps') {
        return {
            card: { name: 'Apple GPU (experimental)' },
            note: 'Start with CPU on Mac. GPU acceleration shares memory with other apps and may affect responsiveness.',
        };
    }
    const name = { rocm: 'AMD Radeon', cuda: 'NVIDIA' }[packages.provider];
    return name ? { card: { name } } : {};
}

async function getPlan() {
    if (isDev) return { development: true };
    await startup;
    const { card, note } = await hardware();
    const options = [];
    if (card) options.push(choice(native ? packages.provider : 'cuda', card.name));
    options.push(choice('cpu', 'CPU'));
    if (packages.provider === 'mps') options.reverse();
    if (card) options[0].recommended = true;
    return { options, note, current: current?.device, error, running: Boolean(running), installingDevice };
}

function install(device, send) {
    return new Promise((resolve, reject) => {
        installer = sidecar.python('install', device);
        let reason = '';
        createInterface({ input: installer.stdout }).on('line', line => {
            try { send(JSON.parse(line)); } catch { /* ignore non-progress output */ }
        });
        installer.stderr.on('data', data => { reason = (reason + data).slice(-1000); });
        installer.once('error', reject);
        installer.once('close', code => {
            installer = null;
            if (code === 0) resolve();
            else reject(new Error(reason.trim() || 'Setup was interrupted. Retry to resume.'));
        });
    });
}

async function activate(device, send) {
    await startup;
    const { card } = await hardware();
    if (device !== 'cpu' && !(device === (native ? packages.provider : 'cuda') && card)) throw new Error('This device is unavailable.');
    const selected = { device, uuid: device === 'cuda' ? card.uuid : undefined };
    if (native) fs.mkdirSync(folder, { recursive: true });
    else await install(device, send);
    const previous = current;
    current = null;
    send({ step: 'Starting audio engine', detail: 'Checking ' + device.toUpperCase(), progress: 94 });
    try {
        await sidecar.startBackend(device, selected.uuid, crashed);
        fs.writeFileSync(marker + '.tmp', JSON.stringify(selected));
        fs.renameSync(marker + '.tmp', marker);
        current = selected;
        error = null;
    } catch (err) {
        if (previous) {
            await sidecar.startBackend(previous.device, previous.uuid, crashed);
            current = previous;
        }
        throw err;
    }
}

async function runSetup(device, send) {
    if (isDev) throw new Error('Development uses the local Python environment.');
    if (!running) {
        installingDevice = device;
        running = activate(device, send).catch(err => {
            error = err.message;
            throw err;
        }).finally(() => { running = null; installingDevice = undefined; });
    }
    return running;
}

function cancel() { installer?.kill(); }
function needsSetup() { return !isDev && !current; }

module.exports = { initialize, needsSetup, getPlan, runSetup, cancel };
