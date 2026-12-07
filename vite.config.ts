import {defineConfig} from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          rapier: ['@dimforge/rapier3d-compat'],
          'world-map': ['./src/world/mapData.ts', './src/world/osmGraft.ts'],
          'interior-art': ['./src/world/interiorDetails.ts', './src/world/interiorDetailMain.ts', './src/world/interiorDetailCivic.ts'],
          'regional-art': [
            './src/world/airfieldLakeDetail.ts', './src/world/civicWorldDetail.ts', './src/world/crystalBridgesDetail.ts',
            './src/world/regionalGround.ts', './src/world/regionalLots.ts', './src/world/regionalStreetDetail.ts',
            './src/world/regionalVegetation.ts', './src/world/schoolCampusDetail.ts',
          ],
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
});
