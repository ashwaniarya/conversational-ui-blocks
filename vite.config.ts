import { defineConfig } from 'vite'

// relative base so the built demo embeds from any path (iframe in the blog)
export default defineConfig({ base: './', esbuild: { jsx: 'automatic' } })
