import { defineConfig } from 'vite'
import savix from '@savix/vite-plugin'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [savix(), tailwindcss()],
})
