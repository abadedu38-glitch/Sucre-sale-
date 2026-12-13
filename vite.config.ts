import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    build: {
      rollupOptions: {
        output: {
          entryFileNames: `[name]-[hash].js`,
          chunkFileNames: `[name]-[hash].js`,
          assetFileNames: `[name]-[hash][extname]`
        }
      }
    },
    server: {
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
      }
    },
    plugins: [
      react(), 
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'],
        workbox: {
          maximumFileSizeToCacheInBytes: 5000000,
          importScripts: ['/firebase-messaging-sw.js']
        },
        devOptions: {
          enabled: true
        },
        manifest: {
          id: "/",
          name: "Sucré Salé - Inventario",
          short_name: "Sucré Salé",
          description: "Sistema de gestión de inventario Sucré Salé",
          start_url: "/",
          scope: "/",
          display: "standalone",
          background_color: "#f8fafc",
          theme_color: "#0038A8",
          icons: [
            {
              src: "/icon-192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any"
            },
            {
              src: "/icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any"
            },
            {
              src: "/icon-maskable-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable"
            }
          ]
        }
      })
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        'react-native': 'react-native-web',
      },
    },
  };
});
