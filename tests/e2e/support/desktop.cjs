const { _electron: electron, expect } = require('@playwright/test');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const { appendFileSync } = require('node:fs');
const path = require('node:path');
const net = require('node:net');

const runFile = promisify(execFile);
const root = path.resolve(__dirname, '../../..');

class Desktop {
  constructor(request, info) {
    this.request = request;
    this.info = info;
    this.workspace = info.outputPath('workspace');
    this.library = path.join(this.workspace, 'Library');
    this.backendPort = process.env.E2E_BACKEND_PORT || '15000';
    this.frontendPort = process.env.E2E_FRONTEND_PORT || '15173';
    this.backendUrl = `http://127.0.0.1:${this.backendPort}`;
    this.frontendUrl = `http://localhost:${this.frontendPort}`;
    this.python = process.env.E2E_PYTHON || path.join(root, 'backend/.venv',
      process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    this.children = new Set();
    this.rendererErrors = [];
    this.launchNumber = 0;
    this.logPath = info.outputPath('runtime.log');
  }

  log(name, message) {
    appendFileSync(this.logPath, `[${name}] ${message}\n`);
  }

  spawn(command, args, cwd, name) {
    const child = spawn(command, args, { cwd, env: this.env, windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'] });
    this.children.add(child);
    child.stdout.on('data', data => this.log(name, data));
    child.stderr.on('data', data => this.log(name, data));
    child.on('error', error => { child.launchError = error; this.log(name, error.stack); });
    return child;
  }

  async stop(child) {
    if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
    const exited = new Promise(resolve => child.once('exit', resolve));
    if (process.platform === 'win32') {
      await runFile('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
    } else {
      child.kill('SIGKILL');
    }
    await exited;
  }

  async freePort(port, host) {
    // Windows can briefly retain a port after a previous worker has exited.
    await expect.poll(() => new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once('error', error => error.code === 'EADDRINUSE' ? resolve(false) : reject(error));
      server.listen(Number(port), host, () => server.close(() => resolve(true)));
    }), { timeout: 5000, message: `E2E port ${port} on ${host} is occupied` }).toBe(true);
  }

  async ready(url, child) {
    await expect.poll(async () => {
      if (child.launchError) throw child.launchError;
      if (child.exitCode !== null) throw new Error(`Server exited: ${child.exitCode}; see runtime.log`);
      try { return (await this.request.get(url, { timeout: 2000 })).status(); }
      catch { return 0; }
    }, { timeout: 120_000, message: `Waiting for ${url}` }).toBe(200);
  }

  async start() {
    await fs.mkdir(this.workspace, { recursive: true });
    await fs.writeFile(this.logPath, '');
    const marker = path.join(this.workspace, 'setup.json');
    await fs.writeFile(marker, JSON.stringify({ completedAt: new Date().toISOString() }));
    this.env = { ...process.env, NODE_ENV: 'development', FLASK_DEBUG: 'false',
      UNWEAVE_DESKTOP_TOKEN: require('node:crypto').randomUUID(),
      PYTHONUNBUFFERED: '1', LIBRARY_PATH: this.library,
      UNWEAVE_E2E_CACHE: path.join(this.workspace, 'vite-cache'),
      UPLOAD_PATH: path.join(this.workspace, 'uploads'), UNWEAVE_SETUP_MARKER: marker,
      BACKEND_PORT: this.backendPort, PORT: this.backendPort,
      FRONTEND_PORT: this.frontendPort, VITE_BACKEND_URL: this.backendUrl };
    delete this.env.ELECTRON_RUN_AS_NODE;
    await this.freePort(this.backendPort, '127.0.0.1');
    await this.freePort(this.frontendPort, 'localhost');
    const vite = this.spawn(process.execPath, [path.join(root, 'frontend/node_modules/vite/bin/vite.js'),
      '--host', 'localhost', '--port', this.frontendPort, '--strictPort'], path.join(root, 'frontend'), 'vite');
    await Promise.all([this.startBackend(), this.ready(this.frontendUrl, vite)]);
    await this.launch();
  }

  async startBackend() {
    this.backend = this.spawn(this.python, ['-B', 'api.py'], path.join(root, 'backend'), 'backend');
    await this.ready(`${this.backendUrl}/api/health`, this.backend);
  }

  async launch() {
    this.app = await electron.launch({ executablePath: require('../../../electron/node_modules/electron'),
      args: [path.join(root, 'electron'), `--user-data-dir=${path.join(this.workspace, 'profile')}`],
      cwd: root, env: this.env, timeout: 60_000 });
    this.app.process().stdout.on('data', data => this.log('electron', data));
    this.app.process().stderr.on('data', data => this.log('electron', data));
    this.launchNumber++;
    await this.app.context().tracing.start({ screenshots: true, snapshots: true, sources: true });
    await expect.poll(() => {
      this.page = this.app.windows().find(page => page.url().startsWith(this.frontendUrl));
      return Boolean(this.page);
    }).toBeTruthy();
    this.page.on('pageerror', error => this.rendererErrors.push(error.message));
    this.page.on('console', message => this.log(`renderer:${message.type()}`, message.text()));
    await expect(this.page.locator('.app-container')).toBeVisible();
  }

  async closeApp() {
    if (!this.app) return;
    try {
      await this.app.context().tracing.stop({ path: this.info.outputPath(`trace-${this.launchNumber}.zip`) });
    } finally {
      // A forced backend interruption can leave the renderer showing active work.
      const confirm = this.page?.getByRole('button', { name: 'Quit now', exact: true })
        .click({ timeout: 5000 }).catch(() => {});
      await this.app.close();
      await confirm;
      this.app = null;
    }
  }

  async snapshot() {
    const response = await this.request.get(`${this.backendUrl}/api/active`);
    expect(response.ok()).toBeTruthy();
    return (await response.json()).active_job;
  }

  async database({ afterCrash = false } = {}) {
    let file = path.join(this.library, '.unweave/metadata.db');
    if (afterCrash) {
      // A forced stop can leave a hot journal. Let SQLite recover a copy
      // so the app still sees the original interrupted state on restart.
      if (this.backend?.exitCode === null && this.backend.signalCode === null) {
        throw new Error('Stop the backend before copying its database');
      }
      const dir = await fs.mkdtemp(path.join(this.workspace, 'interrupted-'));
      const copy = path.join(dir, 'metadata.db');
      await fs.copyFile(file, copy);
      for (const suffix of ['-journal', '-wal']) {
        try { await fs.copyFile(file + suffix, copy + suffix); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      file = copy;
    }
    const code = [
      'import sqlite3, json, sys',
      'from pathlib import Path',
      'db = sqlite3.connect(Path(sys.argv[1]).as_uri() + "?mode=" + sys.argv[2], uri=True)',
      'db.row_factory = sqlite3.Row',
      'result = {table: [dict(row) for row in db.execute("SELECT * FROM " + table)] for table in ("projects", "project_files", "processing_jobs", "processing_batches")}',
      'for row in result["processing_batches"]: row["output_paths"] = json.loads(row["output_paths"])',
      'print(json.dumps(result))',
      'db.close()',
    ].join('\n');
    const { stdout } = await runFile(this.python, ['-B', '-c', code, file, afterCrash ? 'rw' : 'ro'], { windowsHide: true });
    return JSON.parse(stdout);
  }

  async dispose() {
    if (this.page && !this.page.isClosed()) {
      await this.page.screenshot({ path: this.info.outputPath('last-screen.png'), fullPage: true }).catch(() => {});
    }
    try { await this.closeApp(); }
    finally {
      const stopped = await Promise.allSettled([...this.children].map(child => this.stop(child)));
      for (const result of stopped) if (result.status === 'rejected') this.log('teardown', result.reason);
      await fs.writeFile(this.info.outputPath('renderer-errors.json'), JSON.stringify(this.rendererErrors, null, 2));
      await this.info.attach('runtime', { path: this.logPath, contentType: 'text/plain' });
    }
  }
}

module.exports = { Desktop };
