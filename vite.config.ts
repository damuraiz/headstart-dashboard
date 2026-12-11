import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/eca-picker/',
  build: {
    outDir: 'dist/eca-picker',
    emptyOutDir: true,
  },
  plugins: [react()],
}));
