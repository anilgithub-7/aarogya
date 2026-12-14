import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    port: 5173,
    proxy: {
      // Proxying in dev keeps the app on one origin, so cookies, CORS and the
      // websocket upgrade all behave the way they will behind nginx in production.
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
      '/ws': { target: 'ws://127.0.0.1:8000', ws: true, changeOrigin: true },
      '/media': { target: 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    // 'hidden' emits the maps but leaves no //# sourceMappingURL comment, so a
    // browser never fetches them and the source is not handed to every visitor —
    // while the files are still there to upload to an error tracker, or to
    // delete from the image, as that pipeline decides.
    sourcemap: 'hidden',
    chunkSizeWarningLimit: 900,
  },
})
