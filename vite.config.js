import { defineConfig } from 'vite';

// GitHub Pages project site: https://<user>.github.io/AIVideoUtilityTools/
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/AIVideoUtilityTools/' : '/',
  root: '.',
  publicDir: 'public',
}));
