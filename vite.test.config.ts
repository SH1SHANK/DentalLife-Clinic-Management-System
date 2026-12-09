import path from "node:path"
import { defineConfig, type Plugin } from "vite"
import { createConfig } from "./vite.config.ts"
import {
  TEST_BUILD_OUT_DIR,
  TEST_ENV_DIR,
  assertIsolatedTestBuild,
} from "./tests/guard/test-environment.ts"

// The browser suite builds into its own directory and reads environment files
// from its own directory, so a concurrent regular build can neither overwrite
// its assets nor leak a production endpoint into the bundle.
function testBuildGuard(): Plugin {
  return {
    name: "hms:test-build-guard",
    configResolved(config) {
      assertIsolatedTestBuild({
        env: config.env,
        envDir: config.envDir,
        outDir: config.build.outDir,
        root: config.root,
      })
    },
  }
}

const config = createConfig([testBuildGuard()])

export default defineConfig({
  ...config,
  envDir: path.resolve(import.meta.dirname, TEST_ENV_DIR),
  build: { ...config.build, outDir: TEST_BUILD_OUT_DIR, emptyOutDir: true },
})
