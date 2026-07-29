import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(), 
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'mask-icon.svg'],
        devOptions: {
          enabled: true
        },
        manifest: {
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
              src: "https://api.iconify.design/lucide:coffee.svg?color=%230038a8",
              sizes: "192x192",
              type: "image/svg+xml",
              purpose: "any"
            },
            {
              src: "https://api.iconify.design/lucide:coffee.svg?color=%230038a8",
              sizes: "512x512",
              type: "image/svg+xml",
              purpose: "any maskable"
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
