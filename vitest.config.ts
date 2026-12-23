import { configDefaults, defineConfig } from "vitest/config";

const shared = {
  sequence: { concurrent: false },
  // Small machines take their time. Only what hangs shall fail for it.
  testTimeout: 60_000,
  hookTimeout: 60_000,
};

export default defineConfig({
  test: {
    // Once, before the first test of any project.
    globalSetup: ["test/support/template.ts"],
    projects: [
      {
        test: {
          ...shared,
          name: "wsctl",
          include: ["src/**/*.test.ts", "test/**/*.test.ts"],
          exclude: [...configDefaults.exclude, "test/browser/**", "test/image/**"],
        },
      },
      // Plugins talk to nothing but their fakes, and have their tables in a database in memory.
      { test: { ...shared, name: "plugins", include: ["plugins/**/test/**/*.test.ts"] } },
      // The whole of wsctl in a browser wants a machine of its own: beside the other tests, a small one took
      // longer than its limits for it. So these come one after the other, once everything else is done. The same goes for
      // the image.
      {
        test: {
          ...shared,
          name: "browser",
          include: ["test/browser/**/*.test.ts", "test/image/**/*.test.ts"],
          maxWorkers: 1,
          sequence: { ...shared.sequence, groupOrder: 1 },
        },
      },
    ],
  },
});
