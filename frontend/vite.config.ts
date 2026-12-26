/// <reference types="vitest" />
import { defineConfig } from "vite"
import viteReact from "@vitejs/plugin-react"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import tsconfigPaths from "vite-tsconfig-paths"
import webpackStats from "rollup-plugin-webpack-stats"

export default defineConfig(({ command }) => ({
  server: {
    port: 3000,
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["src/test/setupTests.ts"],
    restoreMocks: true,
    unstubGlobals: true,
    // typing into the build form is slow in jsdom, more so on a CI runner
    testTimeout: 30_000,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      // without this, files that no test imports are left out of the total
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/routeTree.gen.ts", "src/types/**", "src/**/__tests__/**", "src/test/**"],
      reporter: ["text-summary", "json-summary"],
    },
  },
  ssr: {
    // The build bundles every package, because the image has no node_modules.
    // The dev server can't run most CJS packages that way, so it only bundles
    // these CJS-flavored ones: Node refuses to extract their named exports and
    // the SSR pass blows up.
    noExternal:
      command === "build"
        ? true
        : ["react-use", "react-redux", "axios-hooks", "lru-cache"],
  },
  resolve: {
    // Prefer the ESM build of packages that ship both — otherwise vite picks
    // the `main` (CJS) entry for SSR and we run into named-export issues.
    mainFields: ["module", "browser", "main"],
  },
  plugins: [
    tsconfigPaths({ projects: ["./tsconfig.json"] }),
    // Loads a second copy of React in vitest, which breaks every hook.
    !process.env.VITEST &&
      tanstackStart({
        target: "node-server",
        customViteReactPlugin: true,
      }),
    viteReact(),
    // Bundle stats consumed by .github/workflows/relative-ci.yml.
    // rollup-plugin-webpack-stats transforms Vite's rollup output into the
    // webpack-stats-compatible JSON format the RelativeCI agent expects.
    // Default output path: dist/webpack-stats.json.
    webpackStats(),
  ],
}))
