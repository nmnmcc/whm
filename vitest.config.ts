import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    globalSetup: ["test/support/template.ts"],
    sequence: { concurrent: false },
    // Small machines take their time. Only what hangs shall fail for it.
    testTimeout: 60_000,
  },
});
