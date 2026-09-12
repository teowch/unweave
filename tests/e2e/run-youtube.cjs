const { spawnSync } = require('node:child_process');
const result = spawnSync(process.execPath, [
  require.resolve('@playwright/test/cli'), 'test', 'url-recovery.spec.cjs', ...process.argv.slice(2),
], { stdio: 'inherit', env: { ...process.env, E2E_LIVE_YOUTUBE: '1' } });
if (result.error) console.error(result.error);
process.exit(result.status ?? 1);
