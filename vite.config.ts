import {statSync} from 'node:fs';
import {resolve} from 'node:path';
import {defineConfig, type Connect, type Plugin} from 'vite';

function replicaAssets(): Plugin {
  const tile = /^(?:tiles\/-?\d+_-?\d+(?:(?:\.far)?\.glb|\.col)|(?:architecture|parcels)\/(?:index\.json|-?\d+_-?\d+(?:\.far)?\.glb)|navigation\/-?\d+_-?\d+\.json|ortho-detail\/(?:index\.json|-?\d+_-?\d+\.(?:jpg|png))|manifest\.json|parked-actors\.json|atlas-roads\.bin|(?:BTA6|CREDITS|SOURCES)\.md)$/;
  const guard = (root: string, base: string): Connect.NextHandleFunction => {
    const prefix = `${base}replica/`;
    return (request, response, next) => {
      const pathname = request.url?.split('?', 1)[0];
      if (!pathname?.startsWith(prefix)) return next();
      const relative = pathname.slice(prefix.length);
      const asset = relative.slice(3);
      if (!relative.startsWith('v1/') || !tile.test(asset) ||
          !statSync(resolve(root, 'replica', relative), {throwIfNoEntry: false})?.isFile()) {
        response.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
        response.end('Replica asset not found');
        return;
      }
      if (asset.endsWith('.col')) response.setHeader('Content-Type', 'application/octet-stream');
      else if (asset.endsWith('.glb')) response.setHeader('Content-Type', 'model/gltf-binary');
      next();
    };
  };
  return {
    name: 'replica-static-assets',
    configureServer(server) {
      if (server.config.publicDir) server.middlewares.use(guard(server.config.publicDir, server.config.base));
    },
    configurePreviewServer(server) {
      server.middlewares.use(guard(resolve(server.config.root, server.config.build.outDir), server.config.base));
    },
  };
}

export default defineConfig({
  plugins: [replicaAssets()],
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
