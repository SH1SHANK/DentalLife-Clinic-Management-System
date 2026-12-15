import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import { defineConfig, loadEnv, type Plugin, type UserConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { assertRegularBuildOutput } from './tests/guard/test-environment.ts'
import { execSync } from 'node:child_process'

function resolveBuildId(): string {
  if (process.env.VITE_APP_BUILD_ID) return process.env.VITE_APP_BUILD_ID
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim() || 'dev'
  } catch {
    return 'dev'
  }
}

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

/**
 * PWA (Phase 11.6): injectManifest with a hand-audited custom worker
 * (src/sw.ts). `prompt` update lifecycle — a new worker waits until the
 * in-app UpdatePrompt sends SKIP_WAITING. Precache allowlist is explicit:
 * entry assets, fonts, icons, brand assets, and the shell document only.
 * Registration is manual (injectRegister: false) via src/shared/pwa.
 */
function pwaPlugin(): Plugin[] {
  return VitePWA({
    strategies: 'injectManifest',
    srcDir: 'src',
    filename: 'sw.ts',
    registerType: 'prompt',
    injectRegister: false,
    injectManifest: {
      // The Sentry Vite plugin owns JS source maps (hidden + uploaded);
      // the service worker must never ship its own map into dist.
      sourcemap: false,
      globPatterns: [
        // All hashed JS/CSS (entry + route chunks): bounded by the build,
        // versioned by filename hash, so offline navigation to lazy routes
        // keeps working after install. Still static-only — no data caching.
        // Exception below: the JSZip chunk is excluded — ZIP export fetches
        // presigned files over the network, so it can never work offline and
        // precaching it would only tax every install (~94 KiB).
        'assets/*.js',
        'assets/*.css',
        // Manrope subsets load on demand via unicode-range; only
        // latin/latin-ext are precached (offline exotic glyphs fall back
        // to system fonts). Outfit ships just these two subsets already.
        'assets/manrope-latin*.woff2',
        'assets/outfit-latin-wght-normal-*.woff2',
        'index.html',
        'theme-init.js',
        'favicon.svg',
        'favicons/*',
        'brand-assets/*',
      ],
      globIgnores: ['assets/jszip.min-*.js', 'assets/zxcvbn-*.js', 'assets/posthog-sdk-*.js'],
      maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
    },
    includeAssets: ['favicon.svg', 'favicons/*.png'],
    manifest: {
      id: '/',
      name: 'DentalLife',
      short_name: 'DentalLife',
      description:
        'Clinic records, appointments and team access for DentalLife.',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'any',
      theme_color: '#2563eb',
      background_color: '#f3f4f6',
      icons: [
        {
          src: '/favicons/android-chrome-192x192.png',
          sizes: '192x192',
          type: 'image/png',
        },
        {
          src: '/favicons/android-chrome-512x512.png',
          sizes: '512x512',
          type: 'image/png',
        },
        {
          src: '/favicons/maskable-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
      shortcuts: [
        {
          name: 'New patient',
          short_name: 'New patient',
          url: '/patients/new',
          icons: [{ src: '/favicons/android-chrome-192x192.png', sizes: '192x192' }],
        },
        {
          name: 'Calendar',
          short_name: 'Calendar',
          url: '/calendar',
          icons: [{ src: '/favicons/android-chrome-192x192.png', sizes: '192x192' }],
        },
      ],
    },
    devOptions: {
      enabled: false,
    },
  }) as Plugin[]
}

/**
 * Sentry source-map upload (production builds only). Included only when
 * SENTRY_AUTH_TOKEN is present in the environment (.env.local locally;
 * a CI secret in pipelines) — the plugin then enables hidden source
 * maps, uploads them, and removes them from dist. Without a token the
 * build is byte-identical to before, so tokenless CI stays green.
 * The token itself is a backend/CI secret: never commit it.
 */
function sentryPlugins(env: Record<string, string>): Plugin[] {
  const authToken = env.SENTRY_AUTH_TOKEN?.trim()
  if (!authToken) return []
  return [
    sentryVitePlugin({
      org: 'dental-life-hospital',
      project: 'dentallife-frontend',
      authToken,
      telemetry: false,
    }) as unknown as Plugin,
  ]
}

// Each build composes the shared base with its own guard, so the test build
// never inherits the regular-build guard and vice versa.
export function createConfig(extraPlugins: Plugin[] = []): UserConfig {
  return {
    define: {
      'import.meta.env.VITE_APP_BUILD_ID': JSON.stringify(resolveBuildId()),
    },
    build: {
      // Stable vendor chunks (Pass II WS6): React and Supabase JS change
      // rarely, so isolating them keeps their content hashes stable across
      // app-only deploys — installed PWAs then download only changed
      // chunks on update instead of the whole entry bundle.
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: "vendor-react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
              { name: "vendor-supabase", test: /node_modules[\\/]@supabase[\\/]/ },
              // zxcvbn dictionaries (~1.6MB) must stay a named async chunk:
              // loaded only by password screens via dynamic import, and
              // excluded from the PWA precache below (password creation is
              // always an online flow, so precaching buys nothing).
              { name: "zxcvbn", test: /@zxcvbn-ts[\\/]/ },
              // PostHog SDK (~350KB): lazy telemetry, dynamically imported
              // from the infrastructure bootstrap and excluded from the
              // PWA precache below (analytics is never needed offline;
              // the small wrapper chunk stays precached like Sentry's).
              { name: "posthog-sdk", test: /node_modules[\\/]posthog-js[\\/]/ },
            ],
          },
        },
      },
    },
    plugins: [react(), tailwindcss(), ...pwaPlugin(), ...extraPlugins],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode, command }) =>
  createConfig([
    regularBuildGuard(),
    // Sentry last: after all other plugins, per Sentry's setup docs.
    ...(command === 'build' ? sentryPlugins(loadEnv(mode, process.cwd(), '')) : []),
  ]),
)
