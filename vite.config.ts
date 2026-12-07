import {defineConfig} from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          rapier: ['@dimforge/rapier3d-compat'],
          'world-map': ['./src/world/mapData.ts', './src/world/osmGraft.ts'],
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
});
