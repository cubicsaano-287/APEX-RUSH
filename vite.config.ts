import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // CrazyGames build: relative paths so the game works from any subfolder
  // (a zip upload is served from a path like /en_US/apex-rush/<version>/).
  // The normal build stays root-based for the public site.
  const cg = mode === 'crazygames'
  return {
    base: cg ? './' : '/',
    devtools: {
      // Remove this `apply` property to enable devtools for build as well
      apply: 'serve',
    },
    optimizeDeps: {
      // Rapier ships its own WASM glue module. Pre-bundling it breaks the
      // link between the JS wrapper and the WASM instance in dev mode.
      exclude: ['@dimforge/rapier3d'],
    },
    build: {
      outDir: cg ? 'dist-cg' : 'dist',
      rolldownOptions: {
        output: {
          // Keep the 3D engine and physics out of the menu, records and save
          // chunks. Each vendor group is also capped so no single file is huge;
          // Rollup/Rolldown still shares a module between chunks when needed.
          codeSplitting: {
            groups: [
              { name: 'three', test: /node_modules[\\/]three[\\/]/, maxSize: 420_000 },
              { name: 'rapier', test: /node_modules[\\/]@dimforge[\\/]/, maxSize: 420_000 },
            ],
          },
        },
      },
    },
  }
})
