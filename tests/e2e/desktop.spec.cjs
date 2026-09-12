const { test, expect, _electron: electron } = require('@playwright/test');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');

const root = path.resolve(__dirname, '../..');
const backendPort = process.env.E2E_BACKEND_PORT || '15000';
const frontendPort = process.env.E2E_FRONTEND_PORT || '15173';
const backendUrl = `http://127.0.0.1:${backendPort}`;
const frontendUrl = `http://localhost:${frontendPort}`;
const stemNames = ['vocals_htdemucs.vocal.flac', 'drums_htdemucs.drums.flac',
  'bass_htdemucs.bass.flac', 'other_htdemucs.other.flac'];

const { makeAudio } = require('./support/audio.cjs');

async function requireFreePort(port, host) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () => reject(new Error(
      `Port ${port} on ${host} is occupied. Stop the development app before running E2E.`)));
    server.listen(port, host, () => server.close(resolve));
  });
}

test('upload, separate, play a stem, and reopen the persisted project', async ({ request }, info) => {
  const workspace = info.outputPath('workspace');
  await fs.mkdir(workspace, { recursive: true });
  const library = path.join(workspace, 'Library');
  const setupMarker = path.join(workspace, 'setup.json');
  const fixture = path.join(workspace, 'e2e-tone.wav');
  await fs.writeFile(fixture, makeAudio());
  // This tests an installed runtime, not the GPU package installer.
  await fs.writeFile(setupMarker, JSON.stringify({ completedAt: new Date().toISOString() }));
  const env = { ...process.env, NODE_ENV: 'development', FLASK_DEBUG: 'false',
    PYTHONUNBUFFERED: '1', LIBRARY_PATH: library,
    UPLOAD_PATH: path.join(workspace, 'uploads'), UNWEAVE_SETUP_MARKER: setupMarker,
    BACKEND_PORT: backendPort, FRONTEND_PORT: frontendPort, PORT: backendPort,
    VITE_BACKEND_URL: backendUrl };
  delete env.ELECTRON_RUN_AS_NODE;
  const logs = [];
  const rendererErrors = [];
  const children = new Set();
  let app;
  let page;
  let launchNumber = 0;

  function start(command, args, cwd, name) {
    const child = spawn(command, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    child.stdout.on('data', data => logs.push(`[${name}] ${data}`));
    child.stderr.on('data', data => logs.push(`[${name}] ${data}`));
    child.on('error', error => logs.push(`[${name}] ${error.stack}`));
    return child;
  }

  async function stop(child) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = new Promise(resolve => child.once('exit', resolve));
    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
      await new Promise(resolve => { killer.on('exit', resolve); killer.on('error', resolve); });
    } else {
      child.kill('SIGKILL');
    }
    await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 5000))]);
  }

  async function waitForServer(url, child) {
    await expect.poll(async () => {
      if (child.exitCode !== null) throw new Error(`Server exited (${child.exitCode}). See runtime.log.`);
      try { return (await request.get(url, { timeout: 2000 })).status(); }
      catch { return 0; }
    }, { timeout: 120_000, message: `Waiting for ${url}; see runtime.log on failure` }).toBe(200);
  }

  async function launch() {
    app = await electron.launch({
      executablePath: require('../../electron/node_modules/electron'),
      args: [path.join(root, 'electron'), `--user-data-dir=${path.join(workspace, 'profile')}`],
      cwd: root, env, timeout: 60_000,
    });
    app.process().stdout.on('data', data => logs.push(`[electron] ${data}`));
    app.process().stderr.on('data', data => logs.push(`[electron] ${data}`));
    await app.context().tracing.start({ screenshots: true, snapshots: true, sources: true });
    // Detached DevTools can be the first window in development mode.
    await expect.poll(() => {
      page = app.windows().find(window => window.url().startsWith(frontendUrl));
      return Boolean(page);
    }).toBeTruthy();
    page.on('pageerror', error => rendererErrors.push(error.message));
    page.on('console', message => logs.push(`[renderer:${message.type()}] ${message.text()}`));
    // A recovery dialog intentionally hides the main navigation from accessibility.
    await expect(page.locator('.sidebar')).toBeVisible();
    launchNumber++;
  }

  async function closeApp() {
    if (!app) return;
    try { await app.context().tracing.stop({ path: info.outputPath(`trace-${launchNumber}.zip`) }); }
    finally { await app.close(); app = null; }
  }

  async function openAndPlay(projectId) {
    await page.getByRole('link', { name: 'Library', exact: true }).click();
    await page.getByRole('link').filter({ has: page.getByRole('heading', { name: 'e2e-tone', exact: true }) }).click();
    await expect(page).toHaveURL(new RegExp(`/library/${projectId}$`));
    // Expand each instrument group and verify the actual separated stems in the UI.
    for (const stem of stemNames) {
      const name = page.locator('.browser-stem-name').filter({ hasText: stem.replace(/\.flac$/, '') });
      const toggle = page.locator('.stem-type-group').filter({ has: name }).locator('.type-toggle');
      if (!(await toggle.getAttribute('class')).includes('expanded')) await toggle.click();
      await expect(toggle).toHaveClass(/expanded/);
      await expect(name).toBeVisible();
    }
    const bass = page.locator('.stem-browser-item').filter({ hasText: 'bass_htdemucs.bass' });
    await bass.getByTitle('Add to Player', { exact: true }).click();
    await expect(page.locator('.waveform-container:visible')).toHaveCount(1);
    await expect(page.getByText('Loading Waveform...', { exact: true })).toHaveCount(0);
    await page.getByTitle('Play', { exact: true }).click();
    await expect(page.getByTitle('Pause', { exact: true })).toBeVisible();
    await expect(page.locator('.lcd-time')).not.toHaveText('0:00.0');
    await expect.poll(() => page.locator('.waveform-container audio').evaluateAll(
      elements => elements.some(audio => !audio.paused && audio.currentTime > 0 && audio.readyState >= 2)
    ), { message: 'The separated stem must actually advance in the media player' }).toBeTruthy();
    const row = page.locator('.stem-row:visible');
    await row.getByTitle('Mute', { exact: true }).click();
    await expect.poll(() => row.locator('audio').evaluate(audio => audio.volume)).toBe(0);
    await row.getByTitle('Unmute', { exact: true }).click();
    await expect.poll(() => row.locator('audio').evaluate(audio => audio.volume)).toBeGreaterThan(0);
    await page.getByTitle('Pause', { exact: true }).click();
    await row.getByTitle('Lock', { exact: true }).click();
    await row.click({ button: 'right' });
    await expect(page.getByRole('button', { name: 'Hide', exact: true })).toBeDisabled();
    await page.locator('.editor-header').click();
    await row.getByTitle('Unlock', { exact: true }).click();
    await row.click({ button: 'right' });
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    await expect(page.locator('.stem-row:visible')).toHaveCount(0);
    await bass.getByTitle('Add to Player', { exact: true }).click();
    await expect(page.locator('.stem-row:visible')).toHaveCount(1);
    await expect(page.getByRole('dialog', { name: 'Recover interrupted processing?' })).toHaveCount(0);
  }

  try {
    await requireFreePort(Number(backendPort), '127.0.0.1');
    await requireFreePort(Number(frontendPort), 'localhost');
    const python = process.env.E2E_PYTHON || path.join(root, 'backend', '.venv',
      process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    let backend;
    await test.step('start the real backend and renderer', async () => {
      backend = start(python, ['-B', 'api.py'], path.join(root, 'backend'), 'backend');
      const frontend = start(process.execPath, [path.join(root, 'frontend/node_modules/vite/bin/vite.js'),
        '--host', 'localhost', '--port', frontendPort, '--strictPort'], path.join(root, 'frontend'), 'vite');
      await Promise.all([waitForServer(`${backendUrl}/api/health`, backend), waitForServer(frontendUrl, frontend)]);
      await launch();
    });

    await test.step('upload audio and run real four-stem separation', async () => {
      await page.getByRole('link', { name: 'Split New Track' }).click();
      await page.locator('input[type=file]').setInputFiles(fixture);
      await expect(page.getByRole('checkbox')).toHaveCount(6);
      for (const checkbox of await page.getByRole('checkbox').all()) await checkbox.uncheck();
      await page.getByRole('checkbox', { name: 'Separates audio into 4 stems (vocals, drums, bass, other)', exact: true }).check();
      let response;
      page.on('response', value => {
        if (value.request().method() === 'POST' && value.url().endsWith('/api/process')) response = value;
      });
      await page.getByRole('button', { name: 'Process Track', exact: true }).click();
      const deadline = Date.now() + 15 * 60 * 1000;
      while (!response && Date.now() < deadline) {
        await expect(page.getByRole('dialog', { name: 'Recover interrupted processing?' })).toHaveCount(0);
        // Exercise the hydration endpoint during inference/model download: the prior recovery regression.
        const active = await request.get(`${backendUrl}/api/active`);
        expect(active.ok()).toBeTruthy();
        const snapshot = await active.json();
        expect(['interrupted', 'awaiting_recovery', 'failed']).not.toContain(snapshot.active_job?.job?.state);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      expect(response, 'Processing did not finish within 15 minutes; see runtime.log').toBeTruthy();
      expect(response.ok(), await response.text()).toBeTruthy();
    });

    const history = await (await request.get(`${backendUrl}/api/history`)).json();
    expect(history).toHaveLength(1);
    const project = history[0];
    expect(project.stems).toEqual(expect.arrayContaining(stemNames));
    for (const stem of stemNames) {
      expect((await fs.stat(path.join(library, project.id, stem))).size).toBeGreaterThan(0);
    }
    await test.step('open the project and play audio', () => openAndPlay(project.id));
    await test.step('restart Electron and Flask and reopen the saved project', async () => {
      await closeApp();
      await stop(backend);
      backend = start(python, ['-B', 'api.py'], path.join(root, 'backend'), 'backend-restart');
      await waitForServer(`${backendUrl}/api/health`, backend);
      await launch();
      await openAndPlay(project.id);
      const restored = await (await request.get(`${backendUrl}/api/history`)).json();
      expect(restored).toEqual(history);
    });
    await test.step('rerun an interrupted project from the recovery dialog', async () => {
      await closeApp();
      await stop(backend);
      // Seed an interrupted job in this test's own DB. Real inference and the
      // recovery endpoint/UI remain untouched; this does not simulate a crash.
      const seed = start(python, ['-c', [
        'import sqlite3, sys',
        'db = sqlite3.connect(sys.argv[1])',
        'db.execute("UPDATE processing_jobs SET state = \'awaiting_recovery\', completion_acknowledged_at = NULL WHERE project_id = ?", (sys.argv[2],))',
        'db.execute("UPDATE processing_batches SET state = \'failed\', cleanup_required = 1")',
        'db.commit()',
        'db.close()',
      ].join('\n'), path.join(library, '.unweave', 'metadata.db'), project.id], root, 'seed-recovery');
      const seedCode = await new Promise(resolve => {
        seed.once('exit', resolve);
        seed.once('error', () => resolve(-1));
      });
      expect(seedCode).toBe(0);
      backend = start(python, ['-B', 'api.py'], path.join(root, 'backend'), 'backend-recovery');
      await waitForServer(`${backendUrl}/api/health`, backend);
      await launch();
      const dialog = page.getByRole('dialog', { name: 'Recover interrupted processing?' });
      await expect(dialog).toBeVisible();
      const accepted = page.waitForResponse(response => response.url().endsWith('/recover')
        && response.request().method() === 'POST');
      await dialog.getByRole('button', { name: 'Rerun From Source', exact: true }).click();
      expect((await accepted).ok()).toBeTruthy();
      await expect(dialog).toHaveCount(0);
      await expect.poll(async () => {
        const payload = await (await request.get(`${backendUrl}/api/active`)).json();
        return payload.active_job?.job?.state || 'completed';
      }, { timeout: 15 * 60 * 1000, message: 'Recovery must finish real processing' }).toBe('completed');
      for (const stem of stemNames) {
        expect((await fs.stat(path.join(library, project.id, stem))).size).toBeGreaterThan(0);
      }
      await openAndPlay(project.id);
    });
    expect(rendererErrors).toEqual([]);
  } finally {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: info.outputPath('last-screen.png'), fullPage: true }).catch(() => {});
    }
    try { await closeApp(); }
    finally {
      await Promise.all([...children].map(stop));
      await fs.writeFile(info.outputPath('runtime.log'), logs.join('\n'));
      await fs.writeFile(info.outputPath('renderer-errors.json'), JSON.stringify(rendererErrors, null, 2));
      await info.attach('runtime', { path: info.outputPath('runtime.log'), contentType: 'text/plain' });
    }
  }
});
