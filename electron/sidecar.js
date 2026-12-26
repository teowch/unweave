const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { paths, session } = require('./config');

let port;
let backend;
let stopping = false;

async function reservePort() {
    const socket = net.createServer();
    socket.listen(0, '127.0.0.1');
    await once(socket, 'listening');
    port = socket.address().port;
    socket.close();
    await once(socket, 'close');
}

function address() {
    return 'http://127.0.0.1:' + port + '/' + session;
}

function python(action, device, uuid) {
    const env = {
        ...process.env, ELECTRON_MODE: '1', UNWEAVE_SESSION: session, PORT: String(port),
        LIBRARY_PATH: paths.library, UPLOAD_PATH: paths.uploads, AUDIO_SEPARATOR_MODEL_DIR: paths.models,
    };
    if (uuid) env.CUDA_VISIBLE_DEVICES = uuid;
    else delete env.CUDA_VISIBLE_DEVICES;
    return spawn(paths.pythonExe, [
        '-I', '-B', '-u', '-X', 'utf8', path.join(paths.backendCwd, 'engine.py'), action, paths.engines, device,
    ], { cwd: paths.backendCwd, env, windowsHide: true, stdio: 'pipe' });
}

async function stopBackend() {
    const child = backend;
    backend = null;
    if (!child || child.exitCode !== null || !child.pid) return;
    const closed = once(child, 'close');
    child.stdin.end();
    child.kill();
    await closed;
}

async function startBackend(device, uuid, onCrash) {
    if (stopping) throw new Error('Shutting down');
    fs.mkdirSync(paths.models, { recursive: true });
    await stopBackend();
    const child = python('serve', device, uuid);
    backend = child;
    let ended = false;
    let ready = false;
    let reason = '';
    child.stdout.resume();
    child.stderr.on('data', data => { reason = (reason + data).slice(-2000); });
    child.on('error', error => { reason = error.message; ended = true; });
    child.once('close', (code, signal) => {
        ended = true;
        if (backend !== child) return;
        backend = null;
        if (process.platform === 'darwin' && !stopping) {
            // Record unexpected native exits without persisting stderr, which can contain song paths.
            const line = `${new Date().toISOString()} pid=${child.pid} device=${device} exit=${signal || code}\n`;
            fs.appendFile(path.join(paths.engines, 'separation.log'), line, () => {});
        }
        if (ready && !stopping) onCrash();
    });
    const until = Date.now() + 120000;
    while (!ended && Date.now() < until) {
        await delay(350);
        try {
            const response = await fetch(address() + '/api/health', { signal: AbortSignal.timeout(1500) });
            const info = await response.json();
            if (!ended && info.pid === child.pid && info.status === 'ok' && info.device === device) {
                ready = true;
                return;
            }
        } catch { /* Python may still be loading its native libraries. */ }
    }
    await stopBackend();
    const detail = reason.trim().split('\n').pop() || 'The audio engine took too long to start.';
    throw new Error(device.toUpperCase() + ' startup failed. ' + detail);
}

function shutdown() {
    stopping = true;
    return stopBackend();
}

module.exports = { reservePort, address, startBackend, shutdown, python };
