const { test, expect } = require('@playwright/test');
const { Desktop } = require('./support/desktop.cjs');
const { makeAudio } = require('./support/audio.cjs');

test('new songs and Separate more share a queue and mixer sessions survive restart', async ({ request }, info) => {
  const desktop = new Desktop(request, info);
  test.setTimeout(420000);
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  try {
    await desktop.start();
    const { page, app } = desktop;
    page.setDefaultTimeout(12000);
    const button = name => desktop.page.getByRole('button', { name, exact: true });
    const tab = name => desktop.page.getByRole('link', { name, exact: true });
    const add = async (name, action) => {
      await button('Add song').click();
      await page.locator('input[type=file]').setInputFiles({
        name: name + '.wav', mimeType: 'audio/wav', buffer: makeAudio(),
      });
      await page.getByLabel('Song name').fill(name);
      await button(action).click();
    };
    await tab('Mixer').click();
    await expect(button('Choose from Songs')).toHaveCount(0);
    await add('First', 'Separate song');
    await expect(tab('Processes')).toHaveAttribute('aria-current', 'page');
    await expect(button('Open mix for First')).toBeVisible({ timeout: 150000 });
    await tab('Mixer').click();
    await button('Choose from Songs').click();
    await button('Open mix for First').click();
    await page.getByLabel('Vocals volume').fill('0.72');
    const window = await app.browserWindow(page);
    await window.evaluate(win => win.setSize(900, 600));
    await expect.poll(() => page.evaluate(() => innerHeight)).toBe(600);
    await expect.poll(() => page.locator('.mixer .parts').evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true);
    await window.evaluate(win => win.setSize(1400, 900));

    // Hold a real upload in transit while organizing the queue.
    await page.route('**/api/process', async route => { await hold; await route.continue(); }, { times: 1 });
    await tab('Processes').click();
    await add('Second', 'Separate song');
    await expect(page.locator('.job:not(.finished)')).toContainText('Second');
    await add('Third', 'Add to queue');
    await tab('Mixer').click();
    await button('Separate more').click();
    await page.getByRole('checkbox', { name: 'Vocals and instrumental', exact: true }).check();
    await button('Add to queue').click();
    await page.locator('dialog details summary').click();
    await expect(page.locator('dialog details')).toContainText('Vocals and instrumental');
    await button('View processes').click();
    await button('Process next · First').click();
    const next = page.getByRole('list', { name: 'Up next' }).getByRole('listitem').first();
    await expect(next).toContainText('Separate more');
    await expect(next).toContainText('First');
    await page.locator('.queue-entry').filter({ hasText: 'Third' }).getByRole('button', { name: 'Cancel' }).click();
    await tab('Songs').click();
    await expect(button('Open mix for First')).toBeVisible();
    await expect(page.locator('.job')).toHaveCount(0);
    await tab('Processes').click();
    release();
    await expect(page.locator('.job-kind')).toHaveText('Separate more', { timeout: 120000 });
    await page.locator('.separation-details summary').click();
    await expect(page.locator('.separation-details')).toContainText('Vocals and instrumental');
    await page.screenshot({ path: info.outputPath('processing.png') });
    await expect(page.locator('.job.finished')).toContainText('First', { timeout: 180000 });
    await expect(page.locator('.job.finished')).toContainText('Separate more');
    await page.locator('button.job.finished').click();
    await expect(page.locator('.stem-row')).toHaveCount(6);
    const vocals = page.getByLabel('Vocals source');
    await expect(vocals).toHaveValue('vocals_htdemucs_6s.vocal.flac');
    await expect(vocals).toContainText('Recommended');
    await vocals.selectOption('base_vocals.vocal.flac');
    await expect(page.getByLabel('Vocals volume')).toHaveValue('0.72');
    await expect(page.locator('.stem-row')).toHaveCount(6);
    await window.evaluate(win => win.setSize(900, 600));
    await page.screenshot({ path: info.outputPath('alternate.png') });
    await button('Add Instrumental to mix').click();
    const parts = page.locator('.mixer .parts');
    const player = page.locator('.console');
    const y = (await player.boundingBox()).y;
    await parts.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => parts.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    expect((await player.boundingBox()).y).toBe(y);
    await expect(tab('Mixer')).toBeInViewport({ ratio: 1 });
    await expect(player).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.stem-row').last()).toBeInViewport({ ratio: 1 });
    await tab('Processes').click();
    await button('Clear list').click();
    await expect(page.locator('.job.finished')).toHaveCount(0);
    await desktop.closeApp();
    await desktop.launch();
    await tab('Mixer').click();
    await expect(desktop.page.getByLabel('Vocals source')).toHaveValue('base_vocals.vocal.flac');
    await expect(desktop.page.getByLabel('Vocals volume')).toHaveValue('0.72');
    await expect(desktop.page.locator('.stem-row')).toHaveCount(7);
    expect(desktop.rendererErrors).toEqual([]);
  } finally {
    release();
    await desktop.dispose();
  }
});
