import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the preview build can be hosted from any folder.
  base: './',
  build: { sourcemap: false, chunkSizeWarningLimit: 800 },
});
