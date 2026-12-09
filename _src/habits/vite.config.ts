import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works from any sub-path (e.g. GitHub Pages /habits/).
  base: './',
  plugins: [react()],
  server: { host: true }, // reachable from your phone on the same Wi-Fi
});
