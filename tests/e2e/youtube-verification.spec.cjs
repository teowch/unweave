const { test, expect } = require('@playwright/test')
const { Desktop } = require('./support/desktop.cjs')

test('YouTube verification offers a one-time retry or a local replacement', async ({ request }, info) => {
  const desktop = new Desktop(request, info)
  try {
    await desktop.start()
    const { page } = desktop
    await page.emulateMedia({ colorScheme: null })
    await desktop.app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark' })
    const button = name => page.getByRole('button', { name, exact: true })
    const choose = async (label, name, data) => {
      const picker = page.waitForEvent('filechooser')
      await button(label).click()
      await (await picker).setFiles({ name, mimeType: name.endsWith('.txt') ? 'text/plain' : 'audio/wav',
        buffer: Buffer.from(data) })
    }
    const attempts = []
    let upload
    // Intercept both submissions locally. No real account, media, or model required.
    await page.route('**/api/process-url', route => {
      attempts.push(route.request().postDataJSON())
      return route.fulfill({ status: 422, json: {
        code: 'youtube_verification_required', error: 'YouTube requires sign-in to verify this download.',
        youtube_browsers: route.request().headers()['x-unweave-desktop'] ? ['firefox', 'chrome', 'edge'] : [],
      } })
    })
    await page.route('**/api/process', route => {
      upload = route.request().postDataBuffer().toString()
      return route.fulfill({ json: { id: 'local' } })
    })

    await button('Add song').click()
    await button('Song link').click()
    await page.getByRole('textbox', { name: 'Song link' }).fill('https://www.youtube.com/watch?v=example1234')
    await button('Use link').click()
    await page.getByLabel('Song name').fill('Rehearsal')
    await button('Four parts').click()
    await button('Separate song').click()
    await expect(button('Retry with cookies')).toBeVisible()
    expect(attempts[0]).not.toHaveProperty('youtube_cookies')
    expect(attempts[0]).not.toHaveProperty('youtube_browser')
    await page.screenshot({ path: info.outputPath('verification.png') })
    await button('Sign in to YouTube').click()
    await expect(page.getByText(/temporary browser profile/)).toBeVisible()
    await expect(button('Open Chrome')).toBeVisible()
    await expect(button('Open Edge')).toBeVisible()
    expect(attempts).toHaveLength(1)
    await page.screenshot({ path: info.outputPath('browser-help.png') })
    await button('Open Firefox').click()
    await expect.poll(() => attempts.length).toBe(2)
    expect(attempts[1]).toEqual({ ...attempts[0], youtube_browser: 'firefox' })
    await button('Retry').click()
    await expect.poll(() => attempts.length).toBe(3)
    expect(attempts[2]).toEqual(attempts[0])
    await button('Retry with cookies').click()
    await expect(page.getByRole('link', { name: 'Read the yt-dlp guide' }))
      .toHaveAttribute('href', 'https://github.com/yt-dlp/yt-dlp/wiki/Extractors#exporting-youtube-cookies')
    const win = await desktop.app.browserWindow(page)
    await win.evaluate(w => w.setSize(900, 600))
    await page.screenshot({ path: info.outputPath('cookie-help.png') })
    const retry = 'Choose cookies.txt and retry'
    await choose(retry, 'invalid.txt', '{}')
    await expect(page.getByRole('alert')).toContainText('Netscape')
    expect(attempts).toHaveLength(3)
    await button('Retry with cookies').click()
    const header = '# Netscape HTTP Cookie File'
    const record = '.youtube.com\tTRUE\t/\tTRUE\t0\tTEST\tmock-value'
    await choose(retry, 'cookies.txt', [header, record, record.replace('youtube.com', 'example.com')].join('\n'))
    await expect.poll(() => attempts.length).toBe(4)
    expect(attempts[3]).toEqual({ ...attempts[0], youtube_cookies: header + '\n' + record })
    await button('Retry').click()
    await expect.poll(() => attempts.length).toBe(5)
    expect(attempts[4]).toEqual(attempts[0])
    await choose('Use audio file', 'empty.wav', '')
    await expect(page.getByText(/file is empty/)).toBeVisible()
    await choose('Use audio file', 'take.wav', 'mock-audio')
    await expect.poll(() => upload).toContain('take.wav')
    expect(upload).toContain('Rehearsal')
    expect(upload).toContain('["htdemucs_4s"]')
    expect(upload).not.toContain('mock-value')
    await expect(page.getByRole('heading', { name: 'Stopped' })).toHaveCount(0)

    // Hold a second request at sign-in until cancellation. No browser launches.
    let pending
    await page.route('**/api/active', route => route.fulfill({ json: {
      active_job: pending ? {
        job: { id: 'sign-in', project_id: 'temporary', state: 'running', source_name: 'New recording' },
        waiting_for_sign_in: true, can_cancel: true, steps: [{ id: 'download', kind: 'download', state: 'running' }],
      } : null,
    } }))
    await page.route('**/api/process-url', route => {
      if (!route.request().postDataJSON().youtube_browser) return route.fallback()
      pending = route
    })
    await page.route('**/api/processing/sign-in/cancel', async route => {
      const original = pending
      pending = null
      await route.fulfill({ status: 202, json: { stopping: true } })
      await original.fulfill({ status: 409, json: { cancelled: true, error: 'Sign-in cancelled.' } })
    })
    await button('Add song').click()
    await button('Song link').click()
    await page.getByRole('textbox', { name: 'Song link' }).fill('https://youtu.be/example1234')
    await button('Use link').click()
    await button('Separate song').click()
    await button('Sign in to YouTube').click()
    await button('Open Chrome').click()
    await expect(page.getByText(/close the temporary browser window/)).toBeVisible()
    await button('Cancel').click()
    await expect(page.getByText('Sign-in cancelled.')).toBeVisible()
    await expect(button('Retry')).toHaveCount(0)
    await button('Dismiss').click()
    expect(desktop.rendererErrors).toEqual([])
  } finally {
    await desktop.dispose()
  }
})
