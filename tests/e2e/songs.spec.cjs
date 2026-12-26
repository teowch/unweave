const { test, expect } = require('@playwright/test');
const { Desktop } = require('./support/desktop.cjs');
const { makeAudio } = require('./support/audio.cjs');

test('queue a second song, personalize the mixer, and manage songs', async ({ request }, info) => {
  const desktop = new Desktop(request, info);
  try {
    await desktop.start();
    const { page } = desktop;
    page.setDefaultTimeout(15000);
    const button = name => page.getByRole('button', { name, exact: true });
    const shot = async name => {
      await page.mouse.move(1, 1);
      await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
    };

    await button('Add song').click();
    await button('Use demo').click();
    await expect(button('Separate song')).toBeEnabled();
    await shot('review');
    await button('Separate song').click();
    await expect(page.getByRole('progressbar')).toBeVisible();
    await button('Add song').click();
    await page.locator('input[type=file]').setInputFiles({
      name: 'Take 2.wav', mimeType: 'audio/wav', buffer: makeAudio(),
    });
    await page.getByLabel('Song name').fill('Second take');
    await button('Add to queue').click();
    await expect(page.getByRole('list', { name: 'Up next' }).getByRole('listitem').first()).toContainText('Second take');
    await expect(page.locator('.job .cancel-job')).toBeVisible();
    await shot('queue');
    await expect(page.locator('.job.finished')).toContainText('Second take', { timeout: 240000 });
    await expect(button('Open mix for Night Drive')).toBeVisible();
    await button('Open mix for Second take').click();
    await expect(button('Play')).toBeEnabled();
    await button('Songs').click();
    await button('Open mix for Night Drive').click();
    await expect(button('Play')).toBeEnabled();
    // Read the graph after the panners so an advancing but silent media
    // element (for example, a protocol access error) fails this check.
    await page.evaluate(() => {
      const create = AudioContext.prototype.createStereoPanner;
      AudioContext.prototype.createStereoPanner = function (...args) {
        const panner = create.apply(this, args);
        window.mixMeter ??= this.createAnalyser();
        panner.connect(window.mixMeter);
        return panner;
      };
    });
    const peak = () => page.evaluate(() => {
      const buffer = new Float32Array(window.mixMeter.fftSize);
      window.mixMeter.getFloatTimeDomainData(buffer);
      return Math.max(...buffer);
    });
    await button('Play').click();
    await expect.poll(peak, { timeout: 5000 }).toBeGreaterThan(0.005);
    await button('Pause').click();
    await page.getByLabel('Drums volume').fill('0.72');
    await page.getByLabel('Bass volume').fill('0.84');
    await page.getByLabel('Playback position').fill('5');
    await shot('mix');
    await button('Loop').click();
    const handle = await page.getByLabel('Loop start').boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + 100, handle.y + handle.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => Number(await page.getByLabel('Loop start').inputValue())).toBeGreaterThan(5);
    await shot('loop');
    await button('Original').click();
    const source = page.locator('audio[data-stem="Night_Drive.wav"]');
    await expect.poll(() => source.evaluate(el => ({
      ready: el.readyState, duration: el.duration, error: el.error?.message, network: el.networkState,
      time: el.currentTime, seekable: el.seekable.length,
    })), { timeout: 4500 }).toMatchObject({ duration: 16, seekable: 1 });
    await expect(button('Play')).toBeEnabled({ timeout: 2000 });
    await button('Play').click();
    await expect.poll(peak, { timeout: 5000 }).toBeGreaterThan(0.005);
    await button('Pause').click();
    await shot('original');
    await button('My mix').click();
    await button('Play').click();
    await expect(button('Pause')).toBeVisible();
    await button('Settings').click();
    await expect.poll(() => page.locator('.workspace audio').evaluateAll(items =>
      items.length > 0 && items.every(item => item.paused))).toBe(true);
    const preview = page.locator('.configuring figure.mixer-preview');
    const caption = preview.locator('figcaption');
    await expect(caption).toHaveText('Mixer preview');
    const frame = await preview.boundingBox();
    const label = await caption.boundingBox();
    expect(Math.abs(label.y + label.height / 2 - frame.y)).toBeLessThan(2);
    await expect(preview).toHaveCSS('pointer-events', 'none');
    await expect(preview.locator('button,input,select,a,[tabindex],audio')).toHaveCount(0);
    await expect(page.locator('.configuring .console, .configuring .mixer')).toHaveCount(0);
    const sample = preview.locator('.sample-track').first();
    const waveform = preview.locator('.sample-overview .played');
    const color = () => waveform.evaluate(el => getComputedStyle(el).stroke);
    const initialColor = await color();
    const compact = (await sample.boundingBox()).height;
    const panShape = () => sample.locator('.sample-pan path').first().getAttribute('d');
    const dial = await panShape();
    const mixerSettings = page.getByRole('group', { name: 'Mixer', exact: true });
    const icons = mixerSettings.getByRole('checkbox', { name: 'Instrument icons' });
    await icons.uncheck();
    await expect(sample.locator('span svg')).toHaveCount(0);
    await icons.check();
    await expect(sample.locator('span svg')).toBeVisible();
    await shot('settings');
    await button('Ocean').click();
    await expect.poll(color).not.toBe(initialColor);
    await button('Slider').click();
    await expect.poll(panShape).not.toBe(dial);
    await button('Relaxed').click();
    await expect.poll(async () => (await sample.boundingBox()).height).toBeGreaterThan(compact);
    await shot('settings-relaxed');
    await button('Done').click();
    await expect(page.locator('.workspace.slider-pan')).toBeVisible();
    await expect(button('Play')).toBeEnabled();
    await expect(page.getByLabel('Drums volume')).toHaveValue('0.72');
    await button('Songs').click();
    await expect(page.getByText('Last opened')).toBeVisible();
    await expect(page.locator('.resume-wave path').first()).toHaveAttribute('d', /^M/);
    await shot('songs');
    await button('Open mix for Night Drive').click({ button: 'right' });
    await button('Rename').click();
    await page.getByLabel('Song name').fill('Night Drive II');
    await button('Save').click();
    await expect(button('Open mix for Night Drive II')).toBeVisible();
    await page.reload();
    await button('Settings').click();
    await expect(button('Ocean')).toHaveAttribute('aria-pressed', 'true');
    await button('Done').click();
    await button('Open mix for Second take').press('Shift+F10');
    await button('Delete').click();
    await button('Cancel').click();
    await button('Open mix for Second take').click({ button: 'right' });
    await button('Delete').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(button('Open mix for Second take')).toHaveCount(0);
    await expect(button('Open mix for Night Drive II')).toBeVisible();
    await button('Add song').click();
    await button('Use demo').click();
    await button('Separate song').click();
    await page.locator('.job .cancel-job').click();
    await expect(page.getByRole('alert')).toContainText('Separation cancelled', { timeout: 90000 });
    await button('Dismiss').click();
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    const songs = await (await request.get(desktop.backendUrl + '/api/history')).json();
    expect(songs.map(song => song.name)).toEqual(['Night Drive II']);
    expect(desktop.rendererErrors).toEqual([]);
  } finally {
    await desktop.dispose();
  }
});
