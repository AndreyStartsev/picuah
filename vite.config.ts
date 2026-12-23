import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ command }) => {
  const base = command === 'build' ? '/picuah/' : '/';

  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg'],
        manifest: {
          name: 'Picuah — Строительный контроль',
          short_name: 'Picuah',
          description: 'Мобильный строительный контроль на чертежах PDF с фото, видео, аудио и базой типовых отметок',
          start_url: base,
          scope: base,
          theme_color: '#14202E',
          background_color: '#F5F6F7',
          display: 'standalone',
          orientation: 'any',
          icons: [
            {
              src: 'favicon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any maskable'
            }
          ]
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,woff2,mjs}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024
        }
      })
    ],
    optimizeDeps: {
      include: ['pdfjs-dist']
    }
  };
});
