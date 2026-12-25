import { defineConfig } from 'vite';
// Relative paths, so the build works from a GitHub Pages sub-folder. Pages serves /docs.
export default defineConfig({ base: './', build: { outDir: 'docs', chunkSizeWarningLimit: 800 } });
