import { defineConfig } from 'vitest/config';

// Unit tests for the server libraries (`pnpm test:unit`), resolving the
// @gitroom/* paths from tsconfig.base.json.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: 'node',
    include: ['libraries/nestjs-libraries/src/**/*.spec.ts'],
  },
});
