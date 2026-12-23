/** The commands that look at an installation and change nothing: `doctor` before it runs, and `status` while it does. */
import { NodeDns } from "@effect/platform-node";
import { Array, Console, type DateTime, Effect, Layer, Logger } from "effect";
import { Command } from "effect/cli";

import {
  areCurrent,
  type Check,
  type Finding,
  Examination,
  type Health as State,
  Status,
  type Update,
} from "#domain/Health";
import { resolve } from "#domain/Translated";
import { catalogs } from "#localization/Catalogs";
import { texts } from "#localization/catalogs/en/staff/index";
import { findingText } from "#localization/Findings";
import * as Postgres from "#server/database/Postgres";
import * as Queue from "#server/database/Queue";
import * as Ground from "#server/Ground";
import * as Health from "#server/Health";
import { Jobs } from "#server/Jobs";
import * as Smtp from "#server/mail/Smtp";
import * as Migrations from "#server/Migrations";
import * as Modules from "#server/Modules";
import * as Undici from "#server/modules/Undici";
import { inquiry } from "#server/Operation";
import * as Installed from "#server/plugins/Installed";
import * as Requirements from "#server/Requirements";
import { Reach } from "#server/security/Reach";
import { Vault } from "#server/security/Vault";

import { answer, format, json, table } from "./Answering.ts";
import { codeOf, codes, Ended } from "./Ending.ts";

/** Less than what works needs: whoever only looks makes no directory, and does no job. */
const looking = Layer.mergeAll(Ground.layer, Jobs.layer).pipe(
  Layer.provideMerge(Layer.mergeAll(Smtp.layer, NodeDns.layer, Vault.layer, Queue.layer, Installed.layer)),
  Layer.provideMerge(Layer.merge(Undici.layer, Postgres.layer)),
  Layer.provideMerge(Layer.merge(Reach.layer, Postgres.layerClient)),
  // The answer is all that stands in the output, so that programs can read it.
  Layer.provideMerge(Layer.succeed(Logger.LogToStderr, true)),
);

const { health: own } = texts.health;

const line = ({ ok, says }: Check): string => `${ok ? "✓" : "✗"} ${says}`;

const attention = (findings: ReadonlyArray<Finding>) =>
  Array.isReadonlyArrayEmpty(findings) ? Effect.void : Effect.fail(new Ended({ code: codes.attention }));

/** What findings say in English, as everything of the command line. */
const saying = Effect.gen(function* () {
  const modules = yield* Modules.named;
  return findingText(texts, catalogs.en, yield* format, { modules, translate: (text) => resolve(text, ["en"]) });
});

const checksOf = Effect.fnUntraced(function* ({ findings, fine }: State) {
  const said = yield* saying;
  return [
    ...Array.map(findings, (finding): Check => ({ name: finding._tag, ok: false, says: said(finding) })),
    ...Array.map(fine, (name): Check => ({ name, ok: true, says: own.check[name] })),
  ];
});

/** What there is to say of an installation that could run. */
const looked = Effect.gen(function* () {
  const state = yield* inquiry(Health.state);
  return { findings: state.findings, checks: yield* checksOf(state) };
});

export const doctor = Command.make("doctor", { json }, (asked) =>
  Effect.gen(function* () {
    const needed = yield* Requirements.checks;
    const lacks = Array.filter(needed, ({ ok }) => !ok);
    // Only an installation that could run can tell how it is.
    const state = Array.isReadonlyArrayEmpty(lacks)
      ? yield* Effect.scoped(Effect.flatMap(Layer.build(looking), (context) => Effect.provideContext(looked, context)))
      : null;
    const checks = [...needed, ...(state === null ? [] : state.checks)];
    if (asked.json) yield* answer(Examination, { checks });
    else {
      yield* Console.log(Array.join(Array.map(checks, line), "\n"));
      if (state === null)
        yield* Console.log(
          "\nwsctl does not run like this. Once it is right, run this again: there is more to look at then.",
        );
    }
    if (Array.isReadonlyArrayNonEmpty(lacks)) return yield* new Ended({ code: codeOf(lacks) });
    return yield* state === null ? Effect.void : attention(state.findings);
  }),
).pipe(Command.withDescription("Find out what is missing or not well, and what to do about it"));

/** What runs and how it is, as far as the tables can tell it. */
const statusOf = Effect.gen(function* () {
  const migrations = yield* Migrations.progress;
  return areCurrent(migrations)
    ? { ...(yield* inquiry(Health.state)), migrations }
    : { program: yield* Health.program, migrations };
});

const updateOf = ({ backup, from, to }: Update, at: string) =>
  [
    [own.lastUpdate, `${at}, ${own.fromTo(from, to)}`],
    [own.backupBefore, backup],
  ] as const;

const written = Effect.fnUntraced(function* (status: Status) {
  const { count, fileSize, instantWithZone, number } = yield* format;
  const { migrations, program } = status;
  const general = [
    ["wsctl", program.version],
    ...(program.commit === null ? [] : [[own.commit, program.commit] as const]),
    [own.engine, program.engine],
    ["PostgreSQL", program.database],
    ["Migrations", `${number(migrations.applied)} applied, ${number(migrations.pending.length)} pending`],
  ] as const;
  if (!("vitals" in status)) return `${table(general)}\n\n${line(Requirements.ofProgress(migrations))}`;
  const { fine: _, findings, vitals } = status;
  const said = yield* saying;
  const moment = (at: DateTime.Utc | null, never: string) => (at === null ? never : instantWithZone(at));
  return `${table([
    ...general,
    [own.dailyWork, moment(vitals.dailyWork, own.noDailyWork)],
    [own.jobs, number(vitals.jobs)],
    [own.database, fileSize(vitals.databaseBytes)],
    ...(vitals.disk === null
      ? []
      : [[own.disk, own.ofDisk(fileSize(vitals.disk.free), fileSize(vitals.disk.size))] as const]),
    [own.attachments, own.files(count(vitals.attachments), fileSize(vitals.attachmentBytes))],
    ...(vitals.backups === null ? [] : [[own.lastBackup, moment(vitals.backups.madeAt, own.noBackup)] as const]),
    ...(vitals.lastUpdate === null ? [] : updateOf(vitals.lastUpdate, instantWithZone(vitals.lastUpdate.at))),
  ])}\n\n${
    Array.isReadonlyArrayEmpty(findings)
      ? `✓ ${own.well}`
      : Array.join(
          Array.map(findings, (finding) => `✗ ${said(finding)}`),
          "\n",
        )
  }`;
});

export const status = Command.make("status", { json }, (asked) =>
  Effect.gen(function* () {
    const found = yield* statusOf;
    yield* asked.json ? answer(Status, found) : Effect.flatMap(written(found), (text) => Console.log(text));
    if (!areCurrent(found.migrations)) return yield* new Ended({ code: codes.configuration });
    return yield* "findings" in found ? attention(found.findings) : Effect.void;
  }),
).pipe(
  Command.withDescription("Tell which version runs, whether the tables are up to date, and what is not well"),
  Command.provide(Requirements.after(Requirements.withAnyTables, looking)),
);
