import { Array, Record } from "effect";
import { configDefaults, defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";

const shared = {
  sequence: { concurrent: false },
  // Small machines take their time. Only what hangs shall fail for it.
  testTimeout: 60_000,
  hookTimeout: 60_000,
};

/** One process for many files, and a look at what each leaves in it. */
const together = { isolate: false, setupFiles: ["test/support/unchanged.ts"] };

/**
 * How CI spreads the files over its machines: those of each project by themselves. A file with a browser takes minutes and
 * the others take seconds, so one machine would get several of them by chance and all others would wait for it.
 */
class Spread extends BaseSequencer {
  override shard(files: TestSpecification[]) {
    const projects = Record.values(Array.groupBy(files, ({ project }) => project.name));
    return Promise.all(Array.map(projects, (ofProject) => super.shard(ofProject))).then(Array.flatten);
  }
}

export default defineConfig({
  test: {
    sequence: { sequencer: Spread },
    // Once, before the first test of any project.
    globalSetup: ["test/support/template.ts"],
    projects: [
      {
        test: {
          ...shared,
          ...together,
          name: "wsctl",
          include: ["src/**/*.test.ts", "test/**/*.test.ts"],
          exclude: [...configDefaults.exclude, "test/browser/**", "test/image/**"],
        },
      },
      // Plugins talk to nothing but their fakes, and have their tables in a database in memory.
      { test: { ...shared, ...together, name: "plugins", include: ["plugins/**/test/**/*.test.ts"] } },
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
