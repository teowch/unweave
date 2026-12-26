const { test, expect } = require('@playwright/test');
const { Desktop } = require('./support/desktop.cjs');

test('Windows title bar keeps navigation clear of the window controls', async ({ request }, info) => {
  test.skip(process.platform !== 'win32', 'Windows window controls overlay');
  const desktop = new Desktop(request, info);
  try {
    await desktop.start();
    const { app, page } = desktop;
    const win = await app.browserWindow(page);
    const bar = page.locator('#window-titlebar');
    const tabs = page.getByRole('navigation', { name: 'Main' });
    const settings = bar.getByRole('button', { name: 'Settings', exact: true });
    const header = page.locator('.page-header:visible');
    const done = header.getByRole('button', { name: 'Done', exact: true });
    const checkLayout = async () => {
      await expect(bar.locator('.brand')).toBeVisible();
      await expect(settings).toBeVisible();
      await expect(settings.locator('svg')).toBeVisible();
      await expect(settings).toHaveText('');
      await expect(bar).not.toContainText('Settings');
      await expect(bar.getByRole('heading')).toHaveCount(0);
      await expect(bar.getByRole('link')).toHaveCount(0);
      await expect(tabs.getByRole('link')).toHaveText(['Songs', 'Mixer', 'Processes']);
      await expect.poll(() => tabs.evaluate(nav => {
        const caption = document.querySelector('#window-titlebar').getBoundingClientRect();
        const row = nav.getBoundingClientRect();
        const content = document.querySelector('.main-content').getBoundingClientRect();
        return row.top >= caption.bottom && row.bottom <= content.top &&
          [...nav.children].every(link => link.getBoundingClientRect().top === row.top);
      })).toBe(true);
      await expect(bar.getByRole('button', { name: 'Done' })).toHaveCount(0);
      await expect(header).toHaveCount(1);
      await expect.poll(() => bar.evaluate(element => {
        const overlay = navigator.windowControlsOverlay;
        const area = overlay.getTitlebarAreaRect();
        const buttons = [...element.querySelectorAll('button')];
        return overlay.visible && area.width < innerWidth &&
          element.getBoundingClientRect().top === 0 &&
          document.querySelector('.main-content').getBoundingClientRect().top >= area.bottom &&
          getComputedStyle(element).webkitAppRegion === 'drag' &&
          buttons.length > 0 && buttons.every(button => {
            const rect = button.getBoundingClientRect();
            return rect.left >= area.left && rect.right <= area.right &&
              getComputedStyle(button).webkitAppRegion === 'no-drag';
          });
      })).toBe(true);
    };

    await checkLayout();
    await win.evaluate(window => window.setSize(900, 600));
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(900);
    const backTo = async name => {
      const back = header.getByRole('button', { name: name === 'Settings' ? 'Back to Settings' : name, exact: true });
      await expect(back).toBeVisible();
      await expect(back).toHaveAttribute('title', 'Back to ' + name);
      const button = await back.boundingBox();
      const heading = await header.getByRole('heading').boundingBox();
      expect(button.y).toBeGreaterThanOrEqual((await bar.boundingBox()).height);
      expect(Math.abs(button.y + button.height / 2 - heading.y - heading.height / 2)).toBeLessThan(2);
      expect(heading.x - button.x - button.width).toBeGreaterThan(0);
      expect(heading.x - button.x - button.width).toBeLessThanOrEqual(16);
      await back.click();
    };
    await page.getByRole('button', { name: 'Add song', exact: true }).click();
    await checkLayout();
    await backTo('Songs');
    await settings.click();
    await checkLayout();
    await expect(settings).toHaveAttribute('aria-pressed', 'true');
    const title = header.getByRole('heading', { name: 'Settings' });
    await expect(title).toBeVisible();
    await expect(done).toBeVisible();
    const left = await title.boundingBox();
    const right = await done.boundingBox();
    expect(left.y).toBeGreaterThanOrEqual((await bar.boundingBox()).height);
    expect(left.x).toBeLessThan(100);
    expect(right.x + right.width).toBeGreaterThan(800);
    expect(Math.abs(left.y + left.height / 2 - right.y - right.height / 2)).toBeLessThan(2);
    await page.mouse.move(1, 1);
    await page.screenshot({ path: info.outputPath('settings-small.png') });
    await test.step('The page, Ribbon and native controls follow the selected theme', async () => {
      const theme = page.getByRole('group', { name: 'Theme', exact: true });
      const choice = name => theme.getByRole('button', { name, exact: true });
      await expect(choice('Auto')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.configuring .mixer-preview')).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: 'Support Unweave' })).toBeInViewport({ ratio: 1 });
      // Chromium screenshots omit the native caption. Record the actual
      // overlay updates while still letting Electron paint the buttons.
      await win.evaluate(window => {
        const paint = window.setTitleBarOverlay.bind(window);
        window.setTitleBarOverlay = options => {
          window.lastOverlay = options;
          return paint(options);
        };
      });
      const checkTheme = async dark => {
        await expect(bar).toHaveCSS('background-color', dark ? 'rgb(27, 28, 35)' : 'rgb(255, 255, 255)');
        await expect.poll(() => win.evaluate(window => ({
          frame: window.getBackgroundColor().toLowerCase(),
          overlay: window.lastOverlay,
        }))).toEqual({
          frame: dark ? '#15161b' : '#fcfcfe',
          overlay: { color: dark ? '#1b1c23' : '#ffffff', symbolColor: dark ? '#cfcedc' : '#605f72', height: 42 },
        });
      };
      const brand = bar.getByRole('img', { name: 'Unweave' });
      const fills = () => brand.locator('svg').evaluateAll(icons => icons.map(icon => getComputedStyle(icon).fill));
      const accent = () => done.evaluate(el => getComputedStyle(el).backgroundColor);
      await page.emulateMedia({ colorScheme: null });
      await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'light'; });
      await expect(brand).toBeVisible();
      const light = ['rgb(23, 23, 34)', 'rgb(23, 23, 34)'];
      await expect.poll(fills).toEqual(light);
      const coral = await accent();
      await page.getByRole('button', { name: 'Ocean' }).click();
      await expect.poll(accent).not.toEqual(coral);
      expect(await fills()).toEqual(light);
      await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark'; });
      const dark = ['rgb(245, 244, 252)', 'rgb(245, 244, 252)'];
      await expect.poll(fills).toEqual(dark);
      await checkTheme(true);
      await choice('Light').click();
      await checkTheme(false);
      await expect.poll(fills).toEqual(light);
      await page.mouse.move(1, 1);
      await page.screenshot({ path: info.outputPath('light.png') });
      await choice('Dark').click();
      await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'light'; });
      await checkTheme(true);
      await page.mouse.move(1, 1);
      await page.screenshot({ path: info.outputPath('dark.png') });
      await page.reload();
      await expect(choice('Dark')).toHaveAttribute('aria-pressed', 'true');
      await checkTheme(true);
      await page.getByLabel('Custom accent color').fill('#82e606');
      await expect(page.locator('.accentLabel output')).toHaveText('#82E606');
      expect(await fills()).toEqual(dark);
      await choice('Auto').click();
      await checkTheme(false);
      await expect.poll(fills).toEqual(light);
      await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'system'; });
    });
    const system = page.getByRole('button', { name: 'System', exact: true });
    await system.click();
    await expect(header.getByRole('heading', { name: 'System' })).toBeVisible();
    await checkLayout();
    await backTo('Settings');
    await system.click();
    await settings.click();
    await expect(done).toBeVisible();
    await checkLayout();

    await win.evaluate(window => window.maximize());
    await expect.poll(() => win.evaluate(window => window.isMaximized())).toBe(true);
    await checkLayout();
    await win.evaluate(window => window.unmaximize());
    await expect.poll(() => win.evaluate(window => window.isMaximized())).toBe(false);
    await win.evaluate(window => window.minimize());
    await expect.poll(() => win.evaluate(window => window.isMinimized())).toBe(true);
    await win.evaluate(window => window.restore());
    await expect.poll(() => win.evaluate(window => window.isMinimized())).toBe(false);
    await done.click();
    await expect(settings).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.songs-page')).toBeVisible();
    await checkLayout();
    expect(desktop.rendererErrors).toEqual([]);
    await desktop.closeApp();
    expect(page.isClosed()).toBe(true);
  } finally {
    await desktop.dispose();
  }
});
