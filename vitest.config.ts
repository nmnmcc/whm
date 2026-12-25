import { Array, Order, String } from "effect";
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
 * What a file takes, roughly, in times of a file without a browser. The walks through all pages of a side take longer
 * than any other.
 */
const weightOf = ({ moduleId, project }: TestSpecification): number => {
  if (String.includes("/test/browser/pages/")(moduleId)) return 120;
  return project.name === "browser" ? 20 : 1;
};

/**
 * How CI spreads the files over its machines: the heaviest first, each to the machine that has the least to do. By chance
 * one machine would get several of the long ones, and all others would wait for it.
 */
class Spread extends BaseSequencer {
  override shard(files: TestSpecification[]) {
    const { index, count } = this.ctx.config.shard ?? { index: 1, count: 1 };
    const heaviestFirst = Array.sort(
      files,
      Order.combine(
        Order.mapInput(Order.flip(Order.Number), weightOf),
        Order.mapInput(Order.String, ({ moduleId }: TestSpecification) => moduleId),
      ),
    );
    const machines = Array.makeBy(count, (): { load: number; files: TestSpecification[] } => ({ load: 0, files: [] }));
    for (const file of heaviestFirst) {
      const least = Array.reduce(machines, machines[0], (best, next) => (next.load < best.load ? next : best));
      least.load += weightOf(file);
      least.files.push(file);
    }
    return Promise.resolve(machines[index - 1]?.files ?? []);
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
