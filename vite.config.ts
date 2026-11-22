import { defineConfig } from 'vite';

// base './' : itch.io(하위 경로)·Capacitor(file 스킴)·정적 호스팅 어디서든 상대 경로로 동작
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    assetsInlineLimit: 0,
  },
  server: { host: true, allowedHosts: true },
});
