import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // GitHub Pages serves the site from /<repo-name>/; local dev stays at /
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  build: {
    // three.js (used by the lazily loaded ShaderGradient) is ~1 MB on its own
    chunkSizeWarningLimit: 1100,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true
      }
    }
  }
})
