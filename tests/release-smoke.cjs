// Real packaged acceptance check. Use a short local, non-musical test fixture.
const { _electron: electron, expect } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const mac = process.platform === 'darwin';
const [binary, fixture, device = mac ? 'cpu' : 'cuda'] = process.argv.slice(2);
assert((mac ? ['cpu', 'mps'] : ['cpu', 'cuda']).includes(device));
assert(binary && fixture && fs.existsSync(fixture));
const root = path.resolve('test-results');
fs.mkdirSync(root, { recursive: true });
const existing = process.argv[5];
const profile = existing ? path.resolve(existing) : fs.mkdtempSync(path.join(root, 'packaged-'));
assert(profile.startsWith(root + path.sep + 'packaged-'));
console.log('Profile', profile);
// Optional local wheel cache for repeated qualification of the exact same lock.
if (!mac && !existing && process.env.UNWEAVE_TEST_CACHE) {
    const lock = fs.readFileSync(path.resolve('backend/engine-win32-x64.json'));
    const version = crypto.createHash('sha256').update(lock).digest('hex').slice(0, 16);
    const folder = path.join(profile, 'engines', version, 'downloads');
    fs.mkdirSync(folder, { recursive: true });
    const files = JSON.parse(lock);
    for (const { url } of [...files.common, ...files[device]]) {
        const filename = decodeURIComponent(url.split('/').pop());
        const local = path.join(process.env.UNWEAVE_TEST_CACHE, filename);
        if (fs.existsSync(local)) fs.copyFileSync(local, path.join(folder, filename));
    }
}

async function launch(first, interrupt = false) {
    const app = await electron.launch({
        executablePath: path.resolve(binary),
        args: ['--user-data-dir=' + profile],
        env: first ? process.env : { ...process.env, HTTPS_PROXY: 'http://127.0.0.1:1', NO_PROXY: '127.0.0.1,localhost' },
        timeout: 60000,
    });
    let page;
    try {
        page = await app.firstWindow();
        page.setDefaultTimeout(45000);
        await page.waitForLoadState();
        assert.equal(await app.evaluate(({ app }) => app.isPackaged), true);
        assert.equal(await app.evaluate(({ app }) => app.getName()), require('../electron/package.json').name);
        assert.equal(await app.evaluate(({ app }) => app.getVersion()), require('../electron/package.json').version);
        assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile);
        const button = name => page.getByRole('button', { name, exact: true });
        const choose = page.locator('input[name="device"][value="' + device + '"]');
        if (first && mac) {
            await expect(page.locator('input[value="cpu"]')).toBeChecked();
            await expect(page.locator('label:has(input[value="cpu"]) .recommended')).toBeVisible();
            await expect(page.locator('label:has(input[value="mps"])')).toContainText('experimental');
            await choose.check();
            await button('Start engine').click();
        } else if (first) {
            await choose.check();
            const gpu = page.locator('input[value="cuda"]');
            await expect(page.locator('.recommended')).toHaveCount(await gpu.count());
            if (await gpu.count()) await expect(page.locator('label:has(input[value="cuda"])')).toContainText('Recommended');
            await page.screenshot({ path: path.join(profile, 'setup.png') });
            const download = page.getByRole('button', { name: /^Download / });
            console.log('Setup', await download.innerText());
            await download.click();
            await expect(page.getByRole('progressbar')).toBeVisible();
            await page.locator('.setup-details summary').click();
            await expect(page.locator('.setup-details')).toContainText('Verified packages', { timeout: 90000 });
            if (interrupt) {
                await page.screenshot({ path: path.join(profile, 'installing.png') });
                console.log('Closing window during setup');
                return;
            }
            await delay(300);
            await button('Cancel').click();
            await expect(page.getByRole('alert')).toBeVisible();
            assert(!fs.existsSync(path.join(profile, 'Library')), 'Backend started before setup completed');
            console.log('Cancelled cleanly. Retrying.');
            await download.click();
        }
        const until = Date.now() + 20 * 60000;
        let previous;
        while (!(await button('Add song').isVisible()) && Date.now() < until) {
            if (await page.getByRole('alert').isVisible()) throw Error(await page.getByRole('alert').innerText());
            const text = (await page.locator('body').innerText()).slice(-165);
            if (text !== previous) console.log(text.replaceAll('\n', ' '));
            previous = text;
            await delay(2000);
        }
        await expect(button('Add song')).toBeVisible();
        if (first) {
            await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark'; });
            await button('Settings').click();
            await button('Light').click();
            if (!mac) await expect(page.locator('#window-titlebar')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
            await button('Done').click();
        }
        if (!existing) await expect(page.locator('.songs-page')).toHaveCSS('background-color', 'rgb(252, 252, 254)');
        const url = await page.evaluate(() => window.electronAPI.backendUrl);
        assert.equal((await fetch(new URL('/api/health', url))).status, 404);
        const call = async route => {
            const response = await page.evaluate(async endpoint => {
                const result = await fetch(endpoint);
                if (!result.ok) throw Error('HTTP ' + result.status);
                return result.json();
            }, url + '/api/' + route);
            return response;
        };
        const health = await call('health');
        assert.equal(health.device, device);
        const system = await call('settings/system-info');
        assert.equal(system.gpu_accelerated, device !== 'cpu');
        assert.equal(system.ffmpeg_available, true);
        console.log('Engine', system.execution_provider, system.gpu_name, system.pytorch_version);
        if (first) {
            await button('Add song').click();
            await page.locator('input[type=file]').setInputFiles(path.resolve(fixture));
            await button('Six parts').click();
            const response = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/api/process'), {
                timeout: 600000,
            });
            await button('Separate song').click();
            const result = await response;
            if (!result.ok()) throw Error(await result.text());
            console.log('Separation', result.status());
            if (mac) {
                const log = fs.readFileSync(path.join(profile, 'engines', 'separation.log'), 'utf8');
                assert(log.includes('arch=arm64'));
                assert(log.includes('htdemucs_6s released device=' + device.toUpperCase()));
                assert(!log.includes(path.basename(fixture)));
            }
        }
        const history = await call('history');
        assert.equal(history.length, 1);
        const [song] = history;
        assert.equal(song.stems.length, 6);
        const exported = await fetch(url + '/api/project/' + encodeURIComponent(song.id) + '/export', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind: 'wav', parts: song.stems.map(name => ({ name, gain: 0.5, pan: 0 })) }),
        });
        assert.equal(exported.status, 200);
        assert.equal(Buffer.from(await exported.arrayBuffer()).subarray(0, 4).toString(), 'RIFF');
        if (first) {
            await button('Open mix for ' + song.name).click();
        } else {
            await page.getByRole('link', { name: 'Mixer' }).click();
        }
        await expect(button('Play')).toBeEnabled({ timeout: 30000 });
        if (first) {
            await page.getByLabel('Drums volume').fill('0.64');
            await page.getByRole('link', { name: 'Songs' }).click();
            await button('Add to favorites · ' + song.name).click();
            await expect(button('Remove from favorites · ' + song.name)).toBeVisible();
            await button('New collection').click();
            await page.getByLabel('Collection name').fill('Practice set');
            await button('Create').click();
            await button('Add songs').click();
            await page.getByRole('dialog').getByRole('button', { name: song.name, exact: true }).click();
            await button('Add 1 song').click();
            await expect(page.getByRole('dialog')).toHaveCount(0);
            await expect(button('Open mix for ' + song.name)).toBeVisible();
        } else if (!existing) {
            await expect(page.getByLabel('Drums volume')).toHaveValue('0.64');
            console.log('PASS saved mixer session and light mode in the packaged app');
            await page.getByRole('link', { name: 'Songs' }).click();
            await page.getByRole('button', { name: /^Practice set/ }).click();
            await expect(page.getByRole('heading', { name: 'Practice set' })).toBeVisible();
            await expect(button('Remove from favorites · ' + song.name)).toBeVisible();
            console.log('PASS favorites and collection membership survived relaunch');
        }
        console.log('PASS WAV export and six loaded audio tracks');
        console.log('PASS', first ? 'first separation' : 'relaunch', history[0].stems.length);
    } catch (error) {
        if (page) {
            console.log((await page.locator('body').innerText()).slice(0, 400));
            await page.screenshot({ path: path.join(profile, 'failure.png') });
        }
        throw error;
    } finally {
        await app.close();
    }
}

async function run() {
    if (!existing && !mac) {
        await launch(true, true);
        const engine = path.join(profile, 'engines');
        for (const version of fs.readdirSync(engine)) {
            assert(!fs.existsSync(path.join(engine, version, 'active.json')), 'Interrupted engine became active');
        }
        assert(!fs.existsSync(path.join(profile, 'Library')));
    }
    if (!existing) await launch(true);
    await launch(false);
}
run().catch(err => { console.error(err); process.exitCode = 1; });
