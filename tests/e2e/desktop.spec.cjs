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
const stemNames = ['vocals_htdemucs_6s.vocal.flac', 'drums_htdemucs_6s.drums.flac',
  'bass_htdemucs_6s.bass.flac', 'other_htdemucs_6s.other.flac',
  'guitar_htdemucs_6s.guitar.flac', 'piano_htdemucs_6s.piano.flac'];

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
    UNWEAVE_E2E_CACHE: path.join(workspace, 'vite-cache'),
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
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => rendererErrors.push(error.message));
    page.on('console', message => logs.push(`[renderer:${message.type()}] ${message.text()}`));
    // A recovery dialog intentionally hides the main navigation from accessibility.
    await expect(page.locator('.app-container')).toBeVisible();
    launchNumber++;
  }

  async function closeApp() {
    if (!app) return;
    try { await app.context().tracing.stop({ path: info.outputPath(`trace-${launchNumber}.zip`) }); }
    finally { await app.close(); app = null; }
  }

  async function openAndPlay(projectId) {
    const open = page.getByRole('button', { name: /^Open mix( for e2e-tone)?$/ });
    await expect(open).toBeVisible();
    await page.screenshot({ path: info.outputPath('library-' + launchNumber + '.png') });
    await open.click();
    await expect(page).toHaveURL(new RegExp(`/library/${projectId}$`));
    await expect(page.locator('.stem-row:visible')).toHaveCount(6);
    await expect(page.getByTitle('Play', { exact: true })).toBeEnabled();
    const row = page.locator('.stem-row[data-stem="bass_htdemucs_6s.bass.flac"]');
    const bassAudio = page.locator('audio[data-stem="bass_htdemucs_6s.bass.flac"]');
    const original = page.locator('audio:not([data-stem$=".flac"])');
    await page.getByTitle('Play', { exact: true }).click();
    await expect.poll(() => bassAudio.evaluate(audio => audio.currentTime)).toBeGreaterThan(0);
    await page.getByTitle('Pause', { exact: true }).click();
    await row.getByTitle('Mute', { exact: true }).click();
    await expect.poll(() => bassAudio.evaluate(audio => audio.volume)).toBe(0);
    await row.getByTitle('Unmute', { exact: true }).click();
    await expect.poll(() => bassAudio.evaluate(audio => audio.volume)).toBeGreaterThan(0);
    const volume = row.getByRole('slider', { name: 'Bass volume' });
    await expect(volume).toHaveValue(launchNumber === 1 ? '1' : '0.51');
    await volume.fill('0.5');
    await volume.focus();
    await volume.press('ArrowUp');
    await expect(volume).toHaveValue('0.51');
    const position = page.getByRole('slider', { name: 'Playback position' });
    await position.fill('1');
    await page.getByRole('button', { name: 'Original', exact: true }).click();
    await expect.poll(() => bassAudio.evaluate(audio => audio.volume)).toBe(0);
    await expect.poll(() => original.evaluate(audio => audio.volume)).toBe(0.5);
    await expect(position).toHaveValue('1');
    await page.getByRole('button', { name: /Back to my mix/ }).click();
    await expect(volume).toHaveValue('0.51');
    await expect.poll(() => bassAudio.evaluate(audio => audio.volume)).toBeCloseTo(0.255);
    await expect.poll(() => original.evaluate(audio => audio.volume)).toBe(0);
    await row.getByTitle('Solo', { exact: true }).click();
    await expect.poll(() => page.locator('audio[data-stem="vocals_htdemucs_6s.vocal.flac"]').evaluate(audio => audio.volume)).toBe(0);
    await row.getByTitle('Solo', { exact: true }).click();
    await row.getByRole('button', { name: 'Bass options' }).click();
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await row.click({ button: 'right' });
    await expect(page.getByRole('button', { name: 'Remove from mix', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Manage stems/ }).click();
    await expect(page.getByRole('checkbox', { name: 'Bass in mix' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await row.click({ button: 'right' });
    await page.getByRole('button', { name: 'Unlock', exact: true }).click();
    await row.click({ button: 'right' });
    await page.getByRole('button', { name: 'Remove from mix', exact: true }).click();
    await expect(page.locator('.stem-row:visible')).toHaveCount(5);
    await page.getByRole('button', { name: /^Manage stems/ }).click();
    const bass = page.getByRole('checkbox', { name: 'Bass in mix' });
    await expect(bass).not.toBeChecked();
    await bass.check();
    await expect(page.locator('.stem-row:visible')).toHaveCount(6);
    await expect(page.getByRole('combobox', { name: 'Output set' })).toHaveCount(0);
    await expect(page.locator('#results-drawer')).toBeVisible();
    await page.getByRole('button', { name: 'Close stem manager' }).click();
    await expect(row.getByRole('img', { name: 'Bass instrument' })).toBeVisible();
    await row.click({ button: 'right' });
    await expect(page.getByRole('button', { name: 'Download stem' })).toBeVisible();
    await page.keyboard.press('Escape');
    const pan = row.getByRole('slider', { name: 'Bass pan' });
    await pan.fill('0');
    await pan.focus();
    await pan.press('ArrowRight');
    await expect(pan).toHaveValue('0.01');
    await page.getByRole('button', { name: 'Reset mix' }).click();
    await expect(pan).toHaveValue('0');
    await expect(volume).toHaveValue('1');
    await page.getByRole('button', { name: 'Undo reset' }).click();
    await expect(pan).toHaveValue('0.01');
    await expect(volume).toHaveValue('0.51');
    await page.getByRole('button', { name: 'Loop', exact: true }).click();
    await page.getByRole('slider', { name: 'Loop start' }).fill('1');
    await expect(page.getByRole('slider', { name: 'Loop start' })).toHaveValue('1');
    await page.getByRole('button', { name: 'Loop', exact: true }).click();
    const speed = page.getByRole('combobox', { name: 'Playback speed' });
    await speed.selectOption('0.75');
    await expect.poll(() => bassAudio.evaluate(el => el.playbackRate)).toBe(0.75);
    await speed.selectOption('1');
    async function assertAligned() {
      await expect.poll(() => page.locator('.transport-timeline').evaluate(timeline => {
        const bounds = timeline.getBoundingClientRect();
        return [...document.querySelectorAll('.stem-row')].filter(row => getComputedStyle(row).display !== 'none').every(row => {
          const wave = row.querySelector('.waveform-wrapper').getBoundingClientRect();
          const needle = row.querySelector('.row-playhead').getBoundingClientRect();
          const head = timeline.querySelector('.timeline-playhead').getBoundingClientRect();
          return Math.abs((needle.left - wave.left) / wave.width - (head.left - bounds.left) / bounds.width) < .008;
        });
      })).toBeTruthy();
    }
    for (const time of ['0', '1', '2', '4']) { await position.fill(time); await assertAligned(); }
    await position.fill('1');
    const wave = row.locator('.waveform-wrapper');
    await wave.scrollIntoViewIfNeeded();
    const waveBox = await wave.boundingBox();
    await wave.click({ position: { x: waveBox.width / 2, y: waveBox.height / 2 } });
    await expect.poll(async () => Number(await position.inputValue())).toBeCloseTo(2, 1);
    await assertAligned();
    await page.getByRole('button', { name: /^Manage stems/ }).click();
    await assertAligned();
    await page.getByRole('button', { name: 'Close stem manager' }).click();
    await expect(page.locator('.wave-shape:visible')).toHaveCount(7);
    await expect.poll(() => page.locator('.wave-shape:visible').evaluateAll(elements => elements.every(element => {
      const wave = element.querySelector('path');
      return wave.getAttribute('d').length > 100 && Math.abs(wave.getBoundingClientRect().right - element.getBoundingClientRect().right) < 3;
    }))).toBeTruthy();
    const navigation = page.locator('.nav');
    const songHeader = page.locator('.song-header');
    await expect(navigation.getByRole('button', { name: 'Songs' })).toHaveCount(0);
    await expect(songHeader.getByRole('button', { name: 'Songs' })).toBeVisible();
    await expect(navigation.getByRole('button', { name: 'Settings' })).toBeVisible();
    await expect(songHeader.getByRole('heading')).toBeVisible();
    await expect(songHeader.getByRole('group', { name: 'Listen to' })).toBeVisible();
    const exportButton = songHeader.getByRole('button', { name: 'Export', exact: true });
    await expect(exportButton).toBeEnabled();
    await songHeader.scrollIntoViewIfNeeded();
    const checkSongHeader = async () => {
      await expect.poll(() => songHeader.evaluate(header => {
        const back = header.querySelector('.back-link').getBoundingClientRect();
        const cover = header.querySelector('.art').getBoundingClientRect();
        const mixer = document.querySelector('.mixer-bar').getBoundingClientRect();
        return Math.abs(back.left - mixer.left) < 1 &&
          cover.left > back.right && cover.left - back.right <= 16;
      })).toBe(true);
    };
    await checkSongHeader();
    await page.screenshot({ path: info.outputPath('listening-1400x900.png') });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => !w.webContents.getURL().startsWith('devtools:')).setSize(900, 600));
    await expect(page.getByTitle('Play', { exact: true })).toBeInViewport();
    await checkSongHeader();
    await expect.poll(() => songHeader.evaluate(header => {
      const bounds = header.getBoundingClientRect();
      const nav = document.querySelector('.nav').getBoundingClientRect();
      const timeline = document.querySelector('.transport-timeline').getBoundingClientRect();
      return bounds.top >= nav.bottom && bounds.bottom <= timeline.top &&
        header.scrollWidth <= header.clientWidth;
    })).toBe(true);
    expect(await page.locator('.workspace').evaluate(element => element.scrollWidth <= element.clientWidth)).toBeTruthy();
    await assertAligned();
    await page.screenshot({ path: info.outputPath('listening-900x600.png') });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => !w.webContents.getURL().startsWith('devtools:')).setSize(1400, 900));
    await exportButton.click();
    const dialog = page.getByRole('region', { name: 'Export options' });
    await dialog.getByRole('button', { name: 'Close export' }).press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(exportButton).toBeFocused();
    await exportButton.click();
    async function saveDownload(destination) {
      await app.evaluate(({ BrowserWindow }, filename) => {
        const win = BrowserWindow.getAllWindows().find(w => !w.webContents.getURL().startsWith('devtools:'));
        win.webContents.session.once('will-download', (_event, item) => item.setSavePath(filename));
      }, destination);
    }
    const wav = info.outputPath('mix-' + launchNumber + '.wav');
    await saveDownload(wav);
    await dialog.getByRole('button', { name: 'Download WAV' }).click();
    await expect.poll(async () => (await fs.stat(wav).catch(() => null))?.size || 0).toBeGreaterThan(100000);
    expect((await fs.readFile(wav)).toString('ascii', 8, 12)).toBe('WAVE');
    await dialog.getByRole('button', { name: /Separate stems/ }).click();
    await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(6);
    await dialog.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Download ZIP' })).toBeDisabled();
    await dialog.getByRole('checkbox', { name: 'Bass', exact: false }).check();
    await navigation.getByRole('button', { name: 'Settings' }).click();
    await page.locator('.configuring .page-header').getByRole('button', { name: 'Done' }).click();
    await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(1);
    await expect(dialog.getByRole('checkbox', { name: 'Bass', exact: false })).toBeChecked();
    await page.screenshot({ path: info.outputPath('save-stems.png') });
    const downloadPath = info.outputPath(`selected-stems-${launchNumber}.zip`);
    await saveDownload(downloadPath);
    await dialog.getByRole('button', { name: 'Download ZIP' }).click();
    await expect.poll(async () => { try { return (await fs.stat(downloadPath)).size; } catch { return 0; } }).toBeGreaterThan(0);
    const { execFileSync } = require('node:child_process');
    const verified = execFileSync(env.E2E_PYTHON || path.join(root, 'backend/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'), ['-c',
      'import zipfile,sys,pathlib; z=zipfile.ZipFile(sys.argv[1]); names=z.namelist(); assert len(names)==1, names; assert z.read(names[0])==pathlib.Path(sys.argv[2]).read_bytes(); print("verified")',
      downloadPath, path.join(library, projectId, 'bass_htdemucs_6s.bass.flac')], { windowsHide: true }).toString();
    expect(verified.trim()).toBe('verified');
    await dialog.getByRole('button', { name: 'Back to player', exact: true }).click();
    await position.fill('3.9');
    await page.getByTitle('Play', { exact: true }).click();
    await expect.poll(() => page.evaluate(() => {
      if (document.querySelector('button[title="Play"]')) return 'ended';
      return Array.from(document.querySelectorAll('audio'), el => ({
        file: el.dataset.stem, currentTime: el.currentTime, duration: el.duration, ended: el.ended,
        seeking: el.seeking, paused: el.paused, readyState: el.readyState, networkState: el.networkState,
      }));
    }), { timeout: 6000 }).toEqual('ended');
    await page.getByTitle('Play', { exact: true }).click();
    await expect.poll(() => bassAudio.evaluate(audio => audio.currentTime)).toBeLessThan(3.9);
    await page.getByTitle('Pause', { exact: true }).click();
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

    await test.step('import options recover from load failures and preserve extra parts across presets', async () => {
      const modulePayload = await (await request.get(`${backendUrl}/api/modules`)).json();
      let catalogMode = 'error';
      await page.route('**/api/modules', route => {
        if (catalogMode === 'error') return route.fulfill({ status: 503, json: { error: 'Test catalog failure' } });
        const modules = catalogMode === 'empty' ? [] : catalogMode === 'missing'
          ? modulePayload.modules.filter(module => module.id !== 'htdemucs_6s') : modulePayload.modules;
        return route.fulfill({ json: { ...modulePayload, modules } });
      });
      await page.getByRole('button', { name: 'Add song', exact: true }).click();
      await page.reload();
      await page.locator('input[type=file]').setInputFiles(fixture);
      await expect(page.getByText('Could not load separation options.', { exact: false })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Separate song', exact: true })).toBeDisabled();
      catalogMode = 'empty';
      await page.getByRole('button', { name: 'Retry options' }).click();
      await expect(page.getByText('No separation options are available.', { exact: false })).toBeVisible();
      catalogMode = 'missing';
      await page.getByRole('button', { name: 'Retry options' }).click();
      await expect(page.getByRole('button', { name: 'Six parts', exact: true })).toBeDisabled();
      await expect(page.getByRole('alert')).toContainText('Choose another separation');
      await expect(page.getByRole('button', { name: 'Separate song', exact: true })).toBeDisabled();
      await page.getByRole('button', { name: 'Four parts', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Four parts', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await page.unroute('**/api/modules');
      await page.reload();
      await page.locator('input[type=file]').setInputFiles(fixture);
      await expect(page.getByRole('button', { name: 'Six parts', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: 'Extra parts' }).click();
      await page.getByRole('checkbox', { name: 'Lead and backing vocal separation' }).check();
      await expect(page.getByRole('checkbox', { name: 'Instrumental', exact: true })).toBeChecked();
      await expect(page.locator('.extra-outputs')).toContainText('Backing vocals');
      await page.getByRole('button', { name: 'Vocals and instrumental', exact: true }).click();
      await expect(page.locator('.song-review .part-list span')).toHaveCount(2);
      await expect(page.locator('.preview-heading')).toContainText('2 separations · 4 files');
      await page.getByRole('button', { name: 'Six parts', exact: true }).click();
      await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2);
      await page.getByRole('button', { name: 'Clear extras' }).click();
      await page.getByRole('button', { name: 'Extra parts' }).click();
      await page.getByRole('button', { name: 'Change song' }).click();
      await page.getByRole('button', { name: 'Song link', exact: true }).click();
      await page.getByRole('textbox', { name: 'Song link' }).fill('not-a-url');
      await page.getByRole('button', { name: 'Use link', exact: true }).click();
      await expect(page.getByRole('alert')).toContainText('Enter a complete audio or video URL');
      await page.getByRole('button', { name: 'Audio file', exact: true }).click();
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => !w.webContents.getURL().startsWith('devtools:')).setSize(900, 600));
      await page.screenshot({ path: info.outputPath('import-900x600.png'), fullPage: true });
      await page.locator('input[type=file]').setInputFiles(fixture);
      await page.getByRole('button', { name: 'Separate song', exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath('import-900x600-options.png'), fullPage: true });
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => !w.webContents.getURL().startsWith('devtools:')).setSize(1400, 900));
      await page.getByRole('heading', { name: 'Add song', exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath('import-1400x900.png'), fullPage: true });
    });

    await test.step('upload audio with the default six-stem preset', async () => {
      await expect(page.getByRole('button', { name: 'Six parts', exact: true })).toHaveAttribute('aria-pressed', 'true');
      let response;
      page.on('response', value => {
        if (value.request().method() === 'POST' && value.url().endsWith('/api/process')) response = value;
      });
      await page.getByRole('button', { name: 'Separate song', exact: true }).click();
      const deadline = Date.now() + 15 * 60 * 1000;
      let capturedProgress = false;
      while (!response && Date.now() < deadline) {
        await expect(page.getByRole('dialog', { name: 'Recover interrupted processing?' })).toHaveCount(0);
        // Exercise the hydration endpoint during inference/model download: the prior recovery regression.
        const active = await request.get(`${backendUrl}/api/active`);
        expect(active.ok()).toBeTruthy();
        const snapshot = await active.json();
        if (snapshot.active_job && !capturedProgress) {
          capturedProgress = true;
          await page.screenshot({ path: info.outputPath('separation.png') });
        }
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
    expect(project.stems).toHaveLength(6);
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
