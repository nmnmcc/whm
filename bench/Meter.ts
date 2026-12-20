/** What programs take from the machine, as the kernel counts it. */
import { Array, Effect, FileSystem, Number, Option, Schema, String } from "effect";

export interface Meter {
  /** The time of cores, in milliseconds since the program began. */
  readonly time: Effect.Effect<number, never, FileSystem.FileSystem>;
  /** The memory that belongs to nobody else, in megabytes. What is read from files does not count. */
  readonly memory: Effect.Effect<number, never, FileSystem.FileSystem>;
}

const read = (path: string) => FileSystem.FileSystem.use((fs) => fs.readFileString(path));

/** Adds up the numbers that a pattern finds in a file. */
const total = (path: string, pattern: RegExp) =>
  read(path).pipe(
    Effect.map((text) => Option.match(String.match(pattern)(text), { onNone: () => [], onSome: Array.drop(1) })),
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.NonEmptyArray(Schema.FiniteFromString))),
    Effect.map(Number.sumAll),
  );

/** Of a process and its children, those that have ended included. It is counted in hundredths of a second. */
const timeOf = (pid: number | string) =>
  Effect.map(total(`/proc/${pid}/stat`, /^.*\) \S(?: \S+){10} (\d+) (\d+) (\d+) (\d+)/su), (ticks) => ticks * 10);

export const ofProcess = (pid: number): Meter => ({
  time: Effect.gen(function* () {
    const children = yield* read(`/proc/${pid}/task/${pid}/children`);
    const times = yield* Effect.forEach(Array.filter(String.split(children, " "), String.isNonEmpty), (child) =>
      // One that has just ended is counted with its parent.
      Effect.orElseSucceed(timeOf(child), () => 0),
    );
    return (yield* timeOf(pid)) + Number.sumAll(times);
  }).pipe(Effect.orDie),
  memory: total(`/proc/${pid}/status`, /RssAnon:\s+(\d+) kB.*RssShmem:\s+(\d+) kB/su).pipe(
    Effect.map((kilobytes) => kilobytes / 1024),
    Effect.orDie,
  ),
});

/** Of everything that runs in the container to which a process belongs. */
export const ofContainer = Effect.fn("Meter.ofContainer")(function* (pid: string) {
  const group = `/sys/fs/cgroup${String.trim(String.replace("0::", "")(yield* read(`/proc/${pid}/cgroup`)))}`;
  const meter: Meter = {
    time: total(`${group}/cpu.stat`, /usage_usec (\d+)/u).pipe(
      Effect.map((microseconds) => microseconds / 1000),
      Effect.orDie,
    ),
    memory: total(`${group}/memory.stat`, /^anon (\d+)$.*^shmem (\d+)$/msu).pipe(
      Effect.map((bytes) => bytes / 1024 ** 2),
      Effect.orDie,
    ),
  };
  return meter;
}, Effect.orDie);

export const together = (meters: ReadonlyArray<Meter>): Meter => ({
  time: Effect.map(
    Effect.forEach(meters, ({ time }) => time),
    Number.sumAll,
  ),
  memory: Effect.map(
    Effect.forEach(meters, ({ memory }) => memory),
    Number.sumAll,
  ),
});
