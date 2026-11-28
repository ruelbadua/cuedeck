import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import { resolve } from 'path'

const shared = { '@shared': resolve('src/shared') }

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin()], resolve: { alias: shared } },
  preload: { plugins: [externalizeDepsPlugin()], resolve: { alias: shared } },
  renderer: {
    root: 'src/renderer',
    plugins: [react()],
    resolve: { alias: { ...shared, '@': resolve('src/renderer/src') } },
    css: { postcss: { plugins: [tailwindcss({ config: resolve('tailwind.config.js') }), autoprefixer()] } },
    build: { rollupOptions: { input: resolve('src/renderer/index.html') } }
  }
})
