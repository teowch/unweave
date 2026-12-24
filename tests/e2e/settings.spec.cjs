const { test, expect } = require('@playwright/test')
const { Desktop } = require('./support/desktop.cjs')

test('inspect System and compare separation models without leaving the import draft', async ({ request }, info) => {
  const desktop = new Desktop(request, info)
  try {
    await desktop.start()
    const { app, page } = desktop
    const win = await app.browserWindow(page)
    await win.evaluate(w => w.setSize(900, 600))
    const button = name => page.getByRole('button', { name, exact: true })
    const compare = page.getByRole('link', { name: 'Compare separations' })
    const vocals = page.getByRole('checkbox', { name: 'Lead and backing vocal separation' })
    const option = name => page.getByRole('article', { name, exact: true })
    const model = name => page.locator('.model-details tbody').filter({
      has: page.getByText(name, { exact: true }),
    })
    const noOverflow = async () => {
      await expect.poll(() => page.locator('.settings-page').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await button('Add song').click()
    await button('Use demo').click()
    await page.getByLabel('Song name').fill('Settings check')
    await button('Settings').click()
    await button('System').click()
    const system = page.locator('.system-overview')
    await expect(system).toContainText('Audio processing')
    await expect(system).toContainText('Software versions')
    await expect(system).toBeInViewport({ ratio: 1 })
    const setup = system.locator('summary')
    await expect(button('Re-detect GPU')).toHaveCount(0)
    await setup.press('Enter')
    await expect(button('Re-detect GPU')).toBeVisible()
    await expect(system).toContainText('may reinstall')
    await setup.press('Space')
    await expect(button('Re-detect GPU')).toHaveCount(0)
    await noOverflow()

    // Exercise a failed refresh, a CPU-only machine, and missing disk data
    // without invoking the installer or changing the host's drivers.
    let failed = true
    await page.route('**/api/settings/system-info', route => route.fulfill(failed
      ? { status: 503, json: { error: 'Unavailable' } }
      : { json: { gpu_accelerated: false, ffmpeg_available: false, cpu_count: 8 } }))
    await button('Refresh').click()
    await expect(page.getByRole('alert')).toContainText('Couldn’t load system information')
    failed = false
    await button('Retry').click()
    await expect(system).toContainText('Using CPU')
    await expect(system).toContainText('Disk space unavailable')
    await expect(system).toContainText('Not found')
    await expect(system).not.toContainText('Video memory')
    await button('Back to Settings').click()
    await expect(button('Models')).toHaveCount(0)
    await expect(compare).toHaveCount(0)
    await button('Done').click()
    await button('Four parts').click()
    await button('Extra parts').click()
    await vocals.check()
    await compare.click()
    await expect(page.getByRole('heading', { name: 'Compare separations' })).toBeVisible()
    const catalog = page.locator('.model-catalog')
    await expect(catalog).toBeInViewport({ ratio: 1 })
    await expect.poll(() => page.locator('.main-route-content:visible')
      .evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true)
    const six = option('Six parts')
    const four = option('Four parts')
    const pair = option('Vocals and instrumental')
    const lead = option('Lead and backing vocal separation')
    await expect(button('Tracks')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('table', { name: 'Model scores' })).toHaveCount(0)
    await expect(six.locator('li')).toHaveText(['Vocals', 'Drums', 'Bass', 'Guitar', 'Piano', 'Other'])
    await expect(four.locator('li')).toHaveText(['Vocals', 'Drums', 'Bass', 'Other'])
    await expect(pair.locator('li')).toHaveText(['Vocals', 'Instrumental'])
    await expect(six.getByRole('heading', { name: 'Separate guitar and piano' })).toBeVisible()
    await expect(six).toContainText('Each gets its own track')
    await expect(four.getByRole('heading', { name: 'Keep guitar and piano together' })).toBeVisible()
    await expect(four).toContainText('Guitar, piano and the remaining instruments share the Other track')
    await expect(pair.getByRole('heading', { name: 'Separate vocals from instruments' })).toBeVisible()
    await expect(pair).toContainText('dedicated vocal model')
    await expect(lead).toContainText('Separates the lead voice from harmonies and other backing vocals.')
    await expect(option('Male and female vocal separation')).toContainText(
      'Groups male voices on one track and female voices on another.',
    )
    await expect(page.getByRole('region', { name: 'Extra parts' })).toContainText(
      'These splits automatically use the vocal track from Vocals and instrumental.',
    )
    await expect(lead.locator('li')).toHaveText(['Lead vocals', 'Backing vocals'])
    await expect(four).toContainText('Selected')
    await expect(lead).toContainText('Selected')
    await expect(six).not.toContainText('Selected')
    await expect(catalog.getByText('Male vocals', { exact: true })).toHaveCount(1)
    const boxes = await Promise.all([six, four, pair].map(item => item.locator('ul').boundingBox()))
    expect(boxes[0].x).toBeLessThan(boxes[1].x)
    expect(boxes[1].x).toBeLessThan(boxes[2].x)
    for (const box of boxes.slice(1)) {
      expect(box.y).toBeCloseTo(boxes[0].y)
      expect(box.height).toBeCloseTo(boxes[0].height)
    }
    await button('Model details').press('Enter')
    await expect(page.getByRole('table', { name: 'Model scores' })).toBeVisible()
    await expect(model('Six parts').locator('code')).toHaveText('htdemucs_6s.yaml')
    await expect(model('Lead and backing vocal separation')).toContainText('Vocals and instrumental')
    await expect(model('Male and female vocal separation · Alternate')).toContainText('Separate more')
    await button('Settings').click()
    await expect(page.getByRole('table', { name: 'Model scores' })).toBeHidden()
    await button('Done').click()
    await expect(button('Model details')).toHaveAttribute('aria-pressed', 'true')
    await expect(model('Six parts').locator('code')).toBeVisible()
    await noOverflow()
    await win.evaluate(w => w.webContents.setZoomFactor(1.5))
    await noOverflow()
    await button('Tracks').press('Space')
    await expect(four).toContainText('Selected')
    await noOverflow()
    await button('Back to Add song').click()
    await expect(compare).toBeFocused()
    await win.evaluate(w => w.webContents.setZoomFactor(1))
    await expect(page.getByLabel('Song name')).toHaveValue('Settings check')
    await expect(button('Four parts')).toHaveAttribute('aria-pressed', 'true')
    await expect(button('Extra parts')).toHaveAttribute('aria-expanded', 'true')
    await expect(vocals).toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'Instrumental', exact: true })).toBeChecked()
    let catalogResponse = null
    await page.route('**/api/modules', route => route.fulfill(catalogResponse
      ? { json: catalogResponse }
      : { status: 503, json: { error: 'Unavailable' } }))
    await compare.click()
    await expect(page.getByRole('alert')).toContainText('Couldn’t load separation models')
    catalogResponse = { modules: [] }
    await button('Retry').click()
    await expect(page.getByText('No separation models available.')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(compare).toBeFocused()
    catalogResponse = { modules: [{
      id: 'lead_backing', dependsOn: 'vocal_instrumental', scores: { vocals: { SDR: 0 } },
    }] }
    await compare.click()
    await expect(lead).toContainText('A required model is unavailable')
    await button('Model details').click()
    const leadModel = model('Lead and backing vocal separation')
    await expect(leadModel).toContainText('A required model is unavailable')
    await expect(leadModel.locator('td')).toHaveText(['0.00', '—'])
    await button('Back to Add song').click()
    await expect(vocals).toBeChecked()
    await expect(page.getByLabel('Song name')).toHaveValue('Settings check')
    expect(desktop.rendererErrors).toEqual([])
  } finally {
    await desktop.dispose()
  }
})
