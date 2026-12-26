import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import process from 'node:process'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Desktop tests use their own ports and command locks alongside a running dev app.
  cacheDir: process.env.UNWEAVE_E2E_CACHE,
  // Keep native light-dark() in the desktop build. Lowering it into
  // prefers-color-scheme media queries ignores the user's explicit theme.
  build: { cssTarget: 'chrome130' },
  // './' ensures built assets use relative paths — needed for Electron's file:// protocol
  base: './',
})
