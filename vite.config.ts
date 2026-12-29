import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' → der Build läuft auch in einem Unterordner (z. B. GitHub Pages)
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173 },
});
