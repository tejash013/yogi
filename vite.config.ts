import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    extensions: ['.tsx', '.ts', '.jsx', '.js'],
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/react-router-dom/')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/react-icons/')) {
            return 'vendor-icons';
          }
          if (id.includes('node_modules/axios/') || id.includes('node_modules/zustand/')) {
            return 'vendor-core';
          }
          if (id.includes('node_modules/socket.io-client/') || id.includes('node_modules/engine.io-client/')) {
            return 'vendor-socket';
          }
          if (id.includes('node_modules/qrcode.react/')) {
            return 'vendor-qr';
          }
          if (id.includes('node_modules/zod/')) {
            return 'vendor-zod';
          }
        },
      },
    },
  },
})
