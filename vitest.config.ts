import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    alias: {
      vscode: path.resolve(__dirname, 'tests/mocks/vscode.ts'),
      '@shared': path.resolve(__dirname, 'src/shared'),
    },
  },
});
