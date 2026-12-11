import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,glb}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
      manifest: {
        name: 'SAQR OBD — Toyota Garage',
        short_name: 'SAQR OBD',
        description: 'Advanced Bluetooth OBD-II scanner & live dashboard for FJ Cruiser, 4Runner and Tacoma',
        theme_color: '#0a0a0b',
        background_color: '#0a0a0b',
        display: 'fullscreen',
        orientation: 'any',
        start_url: '/?autostart=1',
        scope: '/',
        id: '/',
        // re-launching (e.g. by the head unit on every ignition) focuses the running app instead of opening a second copy
        launch_handler: { client_mode: ['focus-existing', 'auto'] },
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 2000 },
});
