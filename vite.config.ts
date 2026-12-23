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
})
