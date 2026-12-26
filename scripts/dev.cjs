const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { createInterface } = require('node:readline/promises');
const { setTimeout: delay } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');
const windows = process.platform === 'win32';
const backend = new URL('http://127.0.0.1:5000');
const frontend = new URL('http://localhost:5173');
const env = {
  ...process.env, NODE_ENV: 'development', FLASK_DEBUG: 'false',
  UNWEAVE_DESKTOP_TOKEN: require('node:crypto').randomUUID(),
  PORT: backend.port, FRONTEND_PORT: frontend.port, VITE_BACKEND_URL: backend.origin,
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.ELECTRON_MODE;

// Keep handles to our own processes. Never stop another app by port or name.
const children = new Set();
function launch(name, command, args, directory) {
  const child = spawn(command, args, {
    cwd: path.join(root, directory), env, windowsHide: name !== 'Electron', detached: !windows,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  children.add(child);
  child.once('error', error => fail(name + ' failed to launch. ' + error.message));
  child.once('exit', (code, signal) => {
    children.delete(child);
    if (name === 'Electron' && code === 0) process.exit(0);
    fail(name + ' stopped (' + (signal ?? code) + ').');
  });
}

function fail(message) {
  console.error('[Unweave] ' + message);
  process.exit(1);
}

process.once('exit', () => {
  for (const child of children) {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) continue;
    // On Windows the virtual environment's python.exe can launch a second interpreter.
    if (windows) {
      const result = spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
      if (result.error) console.error(result.error.message);
    } else {
      try { process.kill(-child.pid, 'SIGTERM'); }
      catch (error) { if (error.code !== 'ESRCH') console.error(error.message); }
    }
  }
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => process.exit(0));
}

function checkPort({ hostname, port }) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', error => reject(error.code === 'EADDRINUSE'
      ? new Error('Port ' + port + ' is busy. Close the existing development session and try again.')
      : error));
    probe.listen(Number(port), hostname, () => probe.close(resolve));
  });
}

function checkPorts() {
  return Promise.all([checkPort(backend), checkPort(frontend)]);
}

async function resetLibrary() {
  if (env.LIBRARY_PATH !== undefined) {
    throw new Error('Unset LIBRARY_PATH before resetting the default development library.');
  }
  const library = path.join(fs.realpathSync.native(root), 'Library');
  const original = fs.lstatSync(library, { throwIfNoEntry: false, bigint: true });
  if (!original) return true; // The backend creates a new library on first launch.
  if (!original.isDirectory() || original.isSymbolicLink()) {
    throw new Error('Reset requires a regular Library folder in the project.');
  }

  console.log('[Unweave] This will permanently delete the development library at ' + library);
  console.log('All songs, separated tracks and processing history in this folder will be lost. No backup will be created.');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  let answer;
  try {
    answer = await prompt.question('Delete this library and open Unweave with an empty one? [y/N] ');
  } finally {
    prompt.close();
  }
  if (!/^y(es)?$/i.test(answer.trim())) {
    console.log('[Unweave] Reset cancelled. No changes made.');
    return false;
  }

  // Another session could have started while the prompt was open.
  await checkPorts();
  const current = fs.lstatSync(library, { bigint: true });
  if (!current.isDirectory() || current.isSymbolicLink() ||
      current.dev !== original.dev || current.ino !== original.ino ||
      path.relative(library, fs.realpathSync.native(library)) !== '') {
    throw new Error('The development library changed during confirmation. Reset cancelled.');
  }
  fs.rmSync(library, { recursive: true, maxRetries: 3 });
  console.log('[Unweave] Development library deleted.');
  return true;
}

async function waitFor(url, check) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok && await check(response)) return;
    } catch { /* The server may still be loading. */ }
    await delay(250);
  }
  throw new Error('Timed out waiting for ' + url);
}

async function start() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--reset')) {
    throw new Error('Usage: unweave [--reset]');
  }
  await checkPorts();
  const electron = require('../electron/node_modules/electron');
  const python = path.join(root, 'backend/.venv', windows ? 'Scripts/python.exe' : 'bin/python');
  if (args[0] === '--reset' && !await resetLibrary()) return;
  console.log('[Unweave] Starting the backend and frontend…');
  launch('Backend', python, ['-u', 'api.py'], 'backend');
  launch('Frontend', process.execPath, ['node_modules/vite/bin/vite.js',
    '--host', frontend.hostname, '--port', frontend.port, '--strictPort'], 'frontend');
  await Promise.all([
    waitFor(backend.origin + '/api/health', async res => (await res.json()).status === 'ok'),
    waitFor(frontend, async res => (await res.text()).includes('/@vite/client')),
  ]);
  console.log('[Unweave] Both servers are ready. Opening the desktop app…');
  launch('Electron', electron, ['.'], 'electron');
}

start().catch(error => fail(error.message));
