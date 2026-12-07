import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' para que funcione en GitHub Pages (https://jg22dev.github.io/cuadra/)
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { fs: { allow: ['..'] } },
})
