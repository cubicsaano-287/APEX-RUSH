import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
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
})
