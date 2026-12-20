/** The machine that the benchmark runs on: which core does what, and what it is. */
import { Array, Effect, FileSystem, Number, Option, pipe, String } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { run } from "./Processes.ts";
import type { Cores } from "./Results.ts";
import { Spoiled } from "./Spoiled.ts";

/** What is measured has cores of its own. Neither its database nor the visitors slow it down. */
export const programCores = (cores: Cores) => Array.range(0, cores - 1);
export const databaseCores = "8-11";
const visitorCores = "12-15";
const needed = 16;

/** Runs a program on these cores only. */
export const pinned = (
  cores: number | string,
  [program, ...args]: readonly [string, ...ReadonlyArray<string>],
  options?: ChildProcess.CommandOptions,
) => ChildProcess.make("taskset", ["--cpu-list", `${cores}`, program, ...args], options);

/** Moves this program, which plays the visitors, to its cores. What it starts stays there unless it is pinned. */
export const stepAside = Effect.suspend(() =>
  run(ChildProcess.make("taskset", ["--all-tasks", "--cpu-list", "--pid", visitorCores, `${process.pid}`])),
);

/** What stands behind a name in a file of the kernel. */
const entry = (name: string) => (text: string) =>
  pipe(
    String.linesIterator(text),
    Array.fromIterable,
    Array.findFirst(String.startsWith(name)),
    Option.map((line) => String.trim(String.replace(/^.*?:/u, "")(line))),
  );

export const description = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const processors = yield* fs.readFileString("/proc/cpuinfo");
  const memory = yield* fs.readFileString("/proc/meminfo");
  const kernel = yield* fs.readFileString("/proc/sys/kernel/osrelease");
  return {
    processor: Option.getOrElse(entry("model name")(processors), () => "unknown"),
    cores: Option.match(String.match(/^processor/gmu)(processors), { onNone: () => 0, onSome: Array.length }),
    memory: pipe(
      entry("MemTotal")(memory),
      Option.flatMap((kilobytes) => Number.parse(String.replace(" kB", "")(kilobytes))),
      Option.map((kilobytes) => Number.round(kilobytes / 1024 ** 2, 0)),
      Option.getOrElse(() => 0),
    ),
    kernel: String.trim(kernel),
  };
}).pipe(Effect.orDie);

const installed = (program: string) =>
  ChildProcessSpawner.ChildProcessSpawner.use((spawner) =>
    spawner.exitCode(ChildProcess.make(program, ["--version"], { stdin: "ignore" })),
  ).pipe(Effect.isSuccess);

/** Ends the benchmark here if it could only end later, or with numbers that mean nothing. */
export const check = Effect.fn("Machine.check")(function* (programs: ReadonlyArray<string>) {
  yield* Effect.filterOrFail(
    description,
    ({ cores }) => cores >= needed,
    ({ cores }) => new Spoiled({ reason: `The benchmark needs ${needed} cores, and this machine has ${cores}.` }),
  );
  yield* Effect.filterOrFail(
    Effect.filter(programs, (program) => Effect.map(installed(program), (is) => !is)),
    Array.isReadonlyArrayEmpty,
    (missing) => new Spoiled({ reason: `The benchmark needs what is not installed: ${Array.join(missing, ", ")}.` }),
  );
});
