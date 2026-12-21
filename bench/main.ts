#!/usr/bin/env node
/** Measures wsctl against Paymenter and FOSSBilling: `pnpm bench`. The README beside it says under which conditions. */
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Array, Console, DateTime, Effect, FileSystem, Layer, Schema } from "effect";
import { Command, Flag } from "effect/cli";
import { Digest } from "effect/crypto";
import { FetchHttpClient } from "effect/http";
import { ChildProcess } from "effect/process";

import * as CalendarDate from "#domain/CalendarDate";

import * as Benchmark from "./Benchmark.ts";
import { fossbilling } from "./fossbilling/FossBilling.ts";
import * as Machine from "./Machine.ts";
import { paymenter } from "./paymenter/Paymenter.ts";
import { run } from "./Processes.ts";
import { Cores, Results, SideName, table } from "./Results.ts";
import { amounts, type Side } from "./Side.ts";
import { Spoiled } from "./Spoiled.ts";
import * as Tests from "./Tests.ts";
import { wsctl } from "./wsctl/Wsctl.ts";

const sides: Readonly<Record<SideName, Side>> = { wsctl, paymenter, fossbilling };
const directory = `${import.meta.dirname}/results`;

/** Nothing given means everything. */
const orAll = <A>(given: ReadonlyArray<A>, all: ReadonlyArray<A>) => (Array.isReadonlyArrayEmpty(given) ? all : given);

Command.make(
  "bench",
  {
    rounds: Flag.Int("rounds").pipe(
      Flag.withDescription("How often everything is measured. The results are the medians"),
      Flag.withSchema(Schema.Int.check(Schema.isGreaterThan(0))),
      Flag.withDefault(3),
    ),
    only: Flag.Literals("side", SideName.literals).pipe(
      Flag.withDescription("Only this system. Can be given several times"),
      Flag.atLeast(0),
    ),
    cores: Flag.ChoiceWithValue("cores", [
      ["1", 1],
      ["8", 8],
    ]).pipe(Flag.withDescription("Only on so many cores, and not on 1 and on 8"), Flag.atLeast(0)),
  },
  Effect.fnUntraced(function* ({ cores, only, rounds }) {
    const fs = yield* FileSystem.FileSystem;
    const chosen = Array.map(orAll(only, SideName.literals), (name) => sides[name]);
    yield* Machine.check(["git", "taskset", ...Array.dedupe(Array.flatMap(chosen, ({ needs }) => needs))]);

    const date = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
    const file = `${directory}/${date}.json`;
    yield* Effect.filterOrFail(
      Effect.orDie(fs.exists(file)),
      (exists) => !exists,
      () => new Spoiled({ reason: `There are results of today already. Move ${file} away first.` }),
    );

    const machine = yield* Machine.description;
    const commit = yield* run(
      ChildProcess.make("git", ["describe", "--always", "--dirty", "--abbrev=40", "--exclude=*"], {
        cwd: import.meta.dirname,
      }),
    );
    yield* Machine.stepAside;
    const found = yield* Benchmark.compare({ sides: chosen, cores: orAll(cores, Cores.literals), rounds });

    const results: Results = {
      date,
      commit,
      machine,
      sides: found.sides,
      settings: {
        rounds,
        warmUp: Tests.warmUp,
        measured: Tests.measured,
        mixedDay: Tests.mixedDay,
        changes: Benchmark.changes,
        ...amounts,
      },
      measurements: found.measurements,
    };
    yield* Effect.orDie(fs.makeDirectory(directory, { recursive: true }));
    const written = yield* Effect.orDie(Schema.encodeEffect(Schema.fromJsonString(Results))(results));
    yield* Effect.orDie(fs.writeFileString(file, `${written}\n`));
    yield* Console.log(`\n${table(results)}\n\nWritten to ${file}`);
  }),
).pipe(
  Command.withDescription("Measure wsctl against Paymenter and FOSSBilling"),
  Command.run({ version: "1" }),
  Effect.provide(Layer.mergeAll(NodeServices.layer, FetchHttpClient.layer, Digest.layerWebCrypto)),
  NodeRuntime.runMain,
);
