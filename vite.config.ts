import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages 하위 경로에서도 동작하도록 상대 경로로 빌드
  base: './',
  // Phaser 자체가 커서 경고 기준만 올림
  build: { chunkSizeWarningLimit: 2000 },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
