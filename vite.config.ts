import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { defineConfig, type Plugin, type UserConfig } from 'vite'
import { assertRegularBuildOutput } from './tests/guard/test-environment.ts'

// Test artifacts belong to vite.test.config.ts; a regular build must never
// write into that directory and must never be served to the browser suite.
function regularBuildGuard(): Plugin {
  return {
    name: 'hms:regular-build-guard',
    configResolved(config) {
      assertRegularBuildOutput({ outDir: config.build.outDir, root: config.root })
    },
  }
}

// Each build composes the shared base with its own guard, so the test build
// never inherits the regular-build guard and vice versa.
export function createConfig(extraPlugins: Plugin[] = []): UserConfig {
  return {
    plugins: [react(), tailwindcss(), ...extraPlugins],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig(createConfig([regularBuildGuard()]))
