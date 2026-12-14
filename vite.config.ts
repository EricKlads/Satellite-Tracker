import { defineConfig, type Plugin } from 'vite';
import { cpSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const cesiumBuild = resolve(root, 'node_modules/cesium/Build/Cesium');

/**
 * Cesium needs its static assets (Workers, Assets, Widgets, ThirdParty) served
 * from CESIUM_BASE_URL. In dev Vite serves them straight from node_modules;
 * for production builds we copy them into dist/cesium.
 */
function cesiumStatic(): Plugin {
  let outDir = 'dist';
  return {
    name: 'cesium-static',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      for (const dir of ['Workers', 'Assets', 'Widgets', 'ThirdParty']) {
        cpSync(resolve(cesiumBuild, dir), resolve(outDir, 'cesium', dir), { recursive: true });
      }
    },
  };
}

export default defineConfig(({ command }) => ({
  define: {
    __CESIUM_BASE_URL__: JSON.stringify(
      command === 'serve' ? '/node_modules/cesium/Build/Cesium/' : '/cesium/',
    ),
  },
  plugins: [cesiumStatic()],
  server: {
    // Dev proxy so CelesTrak requests are same-origin regardless of CORS headers.
    proxy: {
      '/celestrak': {
        target: 'https://celestrak.org',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/celestrak/, ''),
      },
    },
  },
}));
