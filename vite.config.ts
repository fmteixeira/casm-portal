import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'

export default defineConfig({
  // cloudflare(): runs worker/index.ts inside `npm run dev`, with local KV and R2.
  plugins: [react(), tailwindcss(), cloudflare()],
})
