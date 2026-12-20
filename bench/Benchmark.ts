/** Puts one system after the other through the tests, several times, and takes the medians. */
import { Array, Console, Effect, Number, Option, Order, Record, Schedule, Stream } from "effect";

import { run } from "./Processes.ts";
import { Cores, type Figures, type Measurement, type Results, SideName, TestName } from "./Results.ts";
import type { Running, Side } from "./Side.ts";
import * as Tests from "./Tests.ts";
import { visiting } from "./Visitors.ts";

/** How many invoices change in a second of the mixed day. */
export const changes = 5;

/** Changes one invoice after the other, and does not end by itself. */
const changing = ({ change, database }: Running) =>
  Effect.gen(function* () {
    const statements = Stream.fromIterable(yield* Tests.customers).pipe(
      Stream.schedule(Schedule.spaced(1000 / changes)),
      Stream.map((customer) => `${change(customer)}\n`),
      Stream.encodeText,
    );
    yield* run(database.client(statements));
    return yield* Effect.never;
  });

const measure = Effect.fn("Benchmark.measure")(function* (running: Running, test: Tests.Test) {
  const { database, meter, urls } = running;
  const { seconds, visitors } = test;
  const measuring = Effect.gen(function* () {
    yield* visiting({ urls, visitors, visits: test.warmUp, seconds: Tests.warmUp });
    const before = yield* Effect.all([meter.time, database.meter.time]);
    const { answers, ...experience } = yield* visiting({ urls, visitors, visits: test.visits, seconds });
    const after = yield* Effect.all([meter.time, database.meter.time]);
    const figures: Figures = {
      ...experience,
      cpu: (after[0] - before[0]) / answers,
      databaseCpu: (after[1] - before[1]) / answers,
      memory: yield* meter.memory,
    };
    return figures;
  });
  const figures = yield* test.changing ? Effect.raceFirst(measuring, changing(running)) : measuring;
  return { test: test.name, visitors, figures };
});

interface Round {
  readonly cores: Cores;
  readonly side: Results["sides"][number];
  readonly tests: ReadonlyArray<Pick<Measurement, "test" | "visitors"> & { readonly figures: Figures }>;
}

/** Installs a system from nothing, measures it and takes it away, so that no round knows of another. */
const round = Effect.fn("Benchmark.round")(function* ({ name, start }: Side, cores: Cores) {
  yield* Console.log(`${name} on ${cores} core${cores === 1 ? "" : "s"}`);
  const running = yield* start(cores);
  const tests = yield* Effect.forEach(yield* Tests.of(running, cores), (test) =>
    Effect.tap(measure(running, test), ({ figures }) =>
      Console.log(`  ${test.name}: ${Number.round(figures.perSecond, 1)} answers/s`),
    ),
  );
  const one: Round = {
    cores,
    side: {
      side: name,
      version: running.version,
      runtime: running.runtime,
      database: running.database.title,
    },
    tests,
  };
  return one;
}, Effect.scoped);

const median = (values: Array.NonEmptyReadonlyArray<number>) => {
  const sorted = Array.sort(values, Order.Number);
  const half = (sorted.length - 1) / 2;
  return (Array.getUnsafe(sorted, Math.floor(half)) + Array.getUnsafe(sorted, Math.ceil(half))) / 2;
};

/** No figure is known better than to so many decimals. */
const decimals: Readonly<Record<keyof Figures, number>> = {
  perSecond: 1,
  p50: 2,
  p99: 2,
  cpu: 3,
  databaseCpu: 3,
  memory: 0,
  bytes: 0,
};

const summary = (rounds: ReadonlyArray<Round>): ReadonlyArray<Measurement> =>
  Array.flatMap(Cores.literals, (cores) =>
    Array.flatMap(TestName.literals, (test) =>
      Array.flatMap(SideName.literals, (side) => {
        const found = Array.flatMap(rounds, (each) =>
          each.cores === cores && each.side.side === side ? Array.filter(each.tests, (one) => one.test === test) : [],
        );
        if (!Array.isReadonlyArrayNonEmpty(found)) return [];
        return [
          {
            cores,
            test,
            side,
            visitors: found[0].visitors,
            ...Record.map(decimals, (precision, figure) =>
              Number.round(median(Array.map(found, ({ figures }) => figures[figure])), precision),
            ),
            rounds: Array.map(found, ({ figures }) => Number.round(figures.perSecond, decimals.perSecond)),
          },
        ];
      }),
    ),
  );

/** In each round everyone has their turn, so that whatever else the machine does meets all of them. */
export const compare = Effect.fn("Benchmark.compare")(function* ({
  cores,
  rounds,
  sides,
}: {
  readonly sides: ReadonlyArray<Side>;
  readonly cores: ReadonlyArray<Cores>;
  readonly rounds: number;
}) {
  const turns = Array.flatMap(cores, (each) =>
    Array.flatMap(Array.range(1, rounds), (number) =>
      Array.map(number % 2 === 0 ? Array.reverse(sides) : sides, (side) => [side, each] as const),
    ),
  );
  const all = yield* Effect.forEach(turns, ([side, each]) => round(side, each));
  return {
    sides: Array.flatMap(sides, ({ name }) =>
      Option.toArray(
        Option.map(
          Array.findFirst(all, ({ side }) => side.side === name),
          ({ side }) => side,
        ),
      ),
    ),
    measurements: summary(all),
  };
});
