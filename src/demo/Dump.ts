/**
 * The database that the demo begins with. A hosting company lives through some
 * months until now, which takes some seconds, and its database is put away.
 */
import { NodeCrypto, NodeServices } from "@effect/platform-node";
import { PgliteClient } from "@effect/sql-pglite";
import * as Drizzle from "drizzle-orm/effect-pglite";
import { migrate } from "drizzle-orm/effect-pglite/migrator";
import { Array, Clock, Duration, Effect, FileSystem, Layer, Path, Redacted, String } from "effect";
import { HttpClient } from "effect/http";

import { Installation } from "#domain/Installation";
import { relations } from "#server/database/relations";
import { Printer } from "#server/documents/Printer";
import { Assets } from "#server/http/Assets";
import * as Installations from "#server/Installations";
import { Mailer } from "#server/mail/Mailer";
import * as Installed from "#server/plugins/Installed";
import * as Tables from "#server/plugins/Tables";

import { given, password } from "./Browser.ts";
import { extensions } from "./Database.ts";
import { staffEmail } from "./Sample.ts";
import * as Story from "./Story.ts";
import * as Time from "./Time.ts";
import * as World from "./World.ts";

/** Nobody looks at the pages yet, and nobody reads the mails and their documents. */
const unseen = Layer.mergeAll(
  Layer.succeed(Mailer, Mailer.of({ isReal: false, send: () => Effect.void, check: () => Effect.void })),
  Layer.succeed(Printer, Printer.of({ print: () => Effect.succeed(new Uint8Array()) })),
  Layer.succeed(Assets, Assets.of({ vite: null, tags: () => "" })),
);

const migrated = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { pglite } = yield* PgliteClient.PgliteClient;
  const directory = yield* path.fromFileUrl(new URL("../../drizzle", import.meta.url));
  const folders = Array.filter(yield* files.readDirectory(directory), String.startsWith("20"));
  yield* Effect.forEach(Array.sort(folders, String.Order), (folder) =>
    Effect.flatMap(files.readFileString(path.join(directory, folder, "migration.sql")), (statements) =>
      Effect.promise(() => pglite.exec(statements)),
    ),
  );
  yield* Tables.migrations(yield* Installed.bundledHere, (config) =>
    Effect.flatMap(Drizzle.makeWithDefaults({ relations }), (database) => migrate(database, config)),
  );
});

const furnished = Effect.gen(function* () {
  const { client } = yield* World.World;
  yield* Installations.install(
    yield* given(Installation, {
      companyName: "Aoi Hosting",
      companyCountry: "JP",
      language: "en",
      timeZone: "Asia/Tokyo",
      currency: "EUR",
      admin: { name: "Ada", email: staffEmail, password: Redacted.make(password) },
    }),
  );
  yield* Effect.provideService(Story.live, HttpClient.HttpClient, client);
});

/** The clock is set back first, as the database looks at it when it is made. */
const past = Layer.effectDiscard(
  Effect.flatMap(Clock.currentTimeMillis, (now) => Time.set(now - Duration.toMillis(Duration.days(Story.days)))),
);

/** A world with an empty database. */
export const empty = World.layer(Story.address).pipe(
  Layer.provide(unseen),
  Layer.provideMerge(Layer.effectDiscard(migrated)),
  Layer.provideMerge(Layer.unwrap(Effect.as(Layer.build(past), PgliteClient.layer({ extensions })))),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

/**
 * Leaves nothing in the database that the demo can do without, as everyone who
 * opens it loads the file: old rows, the templates of other databases, and
 * the log of all that happened.
 */
const slimming = [
  "VACUUM FULL",
  "UPDATE pg_database SET datistemplate = false",
  "DROP DATABASE template0",
  "DROP DATABASE template1",
  // What the log had before is gone once it has begun anew twice.
  ...Array.flatten(Array.replicate(["SELECT pg_switch_wal()", "CHECKPOINT"], 2)),
];

/** Fills an empty world, and answers its database in one file. */
export const make = Effect.gen(function* () {
  yield* furnished;
  const { dumpDataDir, pglite } = yield* PgliteClient.PgliteClient;
  yield* Effect.forEach(slimming, (statement) => Effect.promise(() => pglite.exec(statement)));
  const dump = yield* dumpDataDir("gzip");
  return new Uint8Array(yield* Effect.promise(() => dump.arrayBuffer()));
});
