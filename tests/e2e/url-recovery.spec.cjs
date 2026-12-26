const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Desktop } = require('./support/desktop.cjs');

const { serveAudio } = require('./support/audio-server.cjs');
const liveUrl = process.env.E2E_SONG_URL || (process.env.E2E_LIVE_YOUTUBE === '1'
  ? 'https://www.youtube.com/watch?v=433S3tuuB94' : null);

async function fingerprint(file) {
  const stat = await fs.stat(file);
  return { size: stat.size, mtime: stat.mtimeMs,
    sha256: createHash('sha256').update(await fs.readFile(file)).digest('hex') };
}

for (const action of ['safe resume', 'rerun from source', 'discard']) {
  test(`URL interruption: ${action}`, async ({ request }, info) => {
    test.setTimeout(40 * 60 * 1000);
    const desktop = new Desktop(request, info);
    const source = liveUrl ? null : await serveAudio();
    const sourceUrl = liveUrl || source.url;
    try {
      await desktop.start();
      let interrupted;
      let original;
      let originalFingerprint;
      let submissionResponse;
      const preserved = {};

      await test.step('submit an audio URL and start two separation modules', async () => {
        const page = desktop.page;
        page.on('response', response => {
          if (response.request().method() === 'POST' && response.url().endsWith('/api/process-url')) {
            submissionResponse = response;
          }
        });
        await page.getByRole('button', { name: 'Add song', exact: true }).click();
        await page.getByRole('button', { name: 'Song link', exact: true }).click();
        await page.getByRole('textbox', { name: 'Song link' }).fill(sourceUrl);
        await page.getByRole('button', { name: 'Use link' }).click();
        // Run the mixer preset first, then interrupt the instrumental split.
        await page.getByRole('button', { name: 'Four parts', exact: true }).click();
        await page.getByRole('button', { name: 'Extra parts' }).click();
        await page.getByRole('checkbox', { name: 'Instrumental', exact: true }).check();
        await expect(page.locator('.song-review .part-list span')).toHaveCount(4);
        await expect(page.locator('.preview-heading')).toContainText('2 separations · 6 files');
        await page.getByRole('button', { name: 'Separate song', exact: true }).click();
        if (!liveUrl) {
          await expect(page.locator('.job-estimate')).toHaveText('Four parts · Pass 1 of 2', { timeout: 60_000 });
          await page.screenshot({ path: info.outputPath('advanced-progress.png') });
        }
      });

      await test.step('kill the backend during real inference after the first module completes', async () => {
        const deadline = Date.now() + 15 * 60 * 1000;
        while (Date.now() < deadline) {
          if (submissionResponse) {
            expect(submissionResponse.ok(), await submissionResponse.text()).toBeTruthy();
          }
          const snapshot = await desktop.snapshot();
          if (snapshot) {
            expect(snapshot.job.state, 'Processing must reach the interruption point without failing').toBe('running');
            const [first, second] = snapshot.batches;
            if (first?.state === 'completed' && second?.state === 'running' && second.progress > 0 && second.progress < 95) {
              expect(first.module_id).toBe('htdemucs_4s');
              expect(second.module_id).toBe('vocal_instrumental');
              interrupted = snapshot;
              await desktop.stop(desktop.backend); // Forced termination, not a DB edit or graceful completion.
              break;
            }
          }
          await new Promise(resolve => setTimeout(resolve, 250));
        }
        expect(interrupted, 'Never reached a running second batch with nonzero progress').toBeTruthy();
        await desktop.closeApp();
        const database = await desktop.database({ afterCrash: true });
        expect(database.processing_jobs[0].state).toBe('running');
        expect(database.processing_batches[0].state).toBe('completed');
        expect(database.processing_batches[1].state).toBe('running');
        const projectPath = path.join(desktop.library, interrupted.job.project_id);
        original = database.project_files.find(file => file.role === 'original')?.relative_path;
        // The catalog currently stores source audio with the 'audio' role.
        original ||= (await fs.readdir(projectPath)).find(name => name.endsWith('.wav'));
        expect(original).toBeTruthy();
        originalFingerprint = await fingerprint(path.join(projectPath, original));
        for (const relative of interrupted.batches[0].output_paths) {
          preserved[relative] = await fingerprint(path.join(projectPath, relative));
        }
        interrupted.batches = database.processing_batches;
        await fs.writeFile(info.outputPath('interruption.json'), JSON.stringify({
          observed: interrupted, persisted: database, original, originalFingerprint, preserved,
        }, null, 2));
      });

      await test.step(`restart and choose ${action} in the recovery dialog`, async () => {
        await desktop.startBackend();
        await desktop.launch();
        const dialog = desktop.page.getByRole('dialog', { name: 'Recover interrupted processing?' });
        await expect(dialog).toBeVisible();
        const snapshot = await desktop.snapshot();
        expect(snapshot.job.id).toBe(interrupted.job.id);
        expect(snapshot.job.state).toBe('awaiting_recovery');
        expect(snapshot.recovery.canSafeResume).toBe(true);
        expect(snapshot.recovery.canRerunFromSource).toBe(true);
        await expect(dialog.getByRole('button', { name: 'Recover Project', exact: true })).toBeEnabled();
        await expect(dialog.getByRole('button', { name: 'Rerun From Source', exact: true })).toBeEnabled();
        await expect(dialog.getByRole('button', { name: 'Discard', exact: true })).toBeEnabled();

        if (action === 'discard') {
          await dialog.getByRole('button', { name: 'Discard', exact: true }).click();
          // Discard is only committed after explicit confirmation.
          expect((await desktop.database()).processing_jobs).toHaveLength(1);
          await dialog.getByRole('button', { name: 'Delete Project Folder', exact: true }).click();
        } else {
          const accepted = desktop.page.waitForResponse(response => response.url().endsWith('/recover')
            && response.request().method() === 'POST');
          await dialog.getByRole('button', { name: action === 'safe resume' ? 'Recover Project' : 'Rerun From Source', exact: true }).click();
          const response = await accepted;
          expect(response.ok(), await response.text()).toBeTruthy();
        }
        await expect(dialog).toHaveCount(0);
      });

      const projectPath = path.join(desktop.library, interrupted.job.project_id);
      if (action === 'discard') {
        await test.step('verify discard removed the project, files, jobs, and batches', async () => {
          const database = await desktop.database();
          for (const table of Object.values(database)) expect(table).toHaveLength(0);
          await expect(fs.stat(projectPath)).rejects.toMatchObject({ code: 'ENOENT' });
          expect(await desktop.snapshot()).toBeNull();
          await expect(desktop.page.getByRole('heading', { name: 'No songs yet', exact: true })).toBeVisible();
        });
      } else {
        await test.step('wait for completion and verify preserved or regenerated outputs', async () => {
          const deadline = Date.now() + 20 * 60 * 1000;
          let completed;
          while (Date.now() < deadline) {
            const database = await desktop.database();
            const job = database.processing_jobs.find(job => job.id === interrupted.job.id);
            expect(['running', 'completed']).toContain(job.state);
            if (job.state === 'completed') { completed = database; break; }
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
          expect(completed, 'Recovered inference did not complete').toBeTruthy();
          expect(completed.processing_jobs).toHaveLength(1);
          expect(completed.processing_batches).toHaveLength(2);
          expect(completed.processing_batches.map(batch => batch.state)).toEqual(['completed', 'completed']);
          expect(await fingerprint(path.join(projectPath, original))).toEqual(originalFingerprint);
          const first = completed.processing_batches[0];
          if (action === 'safe resume') {
            expect(first).toEqual(interrupted.batches[0]);
            for (const [relative, before] of Object.entries(preserved)) {
              expect(await fingerprint(path.join(projectPath, relative))).toEqual(before);
            }
          } else {
            expect(first.started_at).not.toBe(interrupted.batches[0].started_at);
            for (const [relative, before] of Object.entries(preserved)) {
              expect((await fingerprint(path.join(projectPath, relative))).mtime).toBeGreaterThan(before.mtime);
            }
          }
          for (const batch of completed.processing_batches) {
            expect(batch.output_paths).toHaveLength(batch.module_id === 'htdemucs_4s' ? 4 : 2);
            for (const relative of batch.output_paths) {
              expect((await fs.stat(path.join(projectPath, relative))).size).toBeGreaterThan(0);
              const waveform = path.join(projectPath, 'waveforms', `${path.parse(relative).name}.json`);
              expect(JSON.parse(await fs.readFile(waveform, 'utf8')).duration).toBeGreaterThan(0);
            }
          }
          await fs.writeFile(info.outputPath('completed.json'), JSON.stringify(completed, null, 2));
          await expect(desktop.page.getByRole('dialog', { name: 'Recover interrupted processing?' })).toHaveCount(0);
          await expect(desktop.page.getByRole('button', { name: /^Open mix/ })).toHaveCount(1);
          await desktop.page.getByRole('button', { name: 'Show tracks' }).click();
          await expect(desktop.page.locator('.job.finished .part-list')).toBeVisible();
          await expect(desktop.page.locator('.job.finished .part-list span')).toHaveCount(5);
          await expect(desktop.page.locator('.job.finished .part-list')).toContainText('Instrumental');
          await expect(desktop.page.locator('.job.finished .part-list small')).toHaveCount(1);
          await desktop.page.screenshot({ path: info.outputPath('advanced-ready.png') });
          await desktop.page.getByRole('button', { name: /^Open mix/ }).click();
          await expect(desktop.page).toHaveURL(new RegExp(`/library/${interrupted.job.project_id}$`));
          await expect(desktop.page.locator('.stem-row')).toHaveCount(4);
          await expect(desktop.page.locator('.stem-row[data-stem*="_htdemucs."]')).toHaveCount(3);
          await expect(desktop.page.getByLabel('Vocals source')).toHaveValue('base_vocals.vocal.flac');
        });
      }
      expect(desktop.rendererErrors).toEqual([]);
    } finally {
      try { await desktop.dispose(); } finally { await source?.close(); }
    }
  });
}
