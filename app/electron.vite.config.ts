import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    plugins: [react()],
    server: {
      // Node 17+ may resolve localhost to ::1 only, while electron loads the
      // renderer over 127.0.0.1 — pin the dev server to IPv4.
      host: '127.0.0.1'
    },
    build: {
      rollupOptions: {
        input: {
          overlay: resolve(__dirname, 'src/renderer/overlay/index.html'),
          main: resolve(__dirname, 'src/renderer/main/index.html')
        }
      }
    }
  }
})
