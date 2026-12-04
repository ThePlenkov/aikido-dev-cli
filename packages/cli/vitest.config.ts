import { defineConfig } from 'vitest/config'

type VitestUserConfig = Parameters<typeof defineConfig>[0]

const config: VitestUserConfig = defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.spec.ts', 'test/**/*.spec.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts', 'src/**/*.tsx'],
    },
  },
})

export default config
