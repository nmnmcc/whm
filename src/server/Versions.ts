/**
 * Takes an installation from one version of wsctl or of a plugin to another, and back.
 *
 * Whoever serves goes on while the tables are brought up to date, and only what wants to write waits. First there is a
 * backup, then the tables change, all in one transaction: if anything fails, it was as if nobody had tried. When it
 * is done, those who serve with the version before end by themselves, as `Requirements.overtaken` says.
 *
 * Such a backup is a directory in `WSCTL_DATA_DIR/backups` with what the archives of `Backups` hold as well. Its files are
 * the same ones as those in use, by a second name, so that they need no space of their own.
 */
import { Array, type Cause, Data, DateTime, Effect, Exit, FileSystem, Option, Order, Path, String } from "effect";
import { SqlClient } from "effect/sql";

import { madeAtOf, nameOf as archiveOf } from "#domain/Backups";

import packageJson from "../../package.json" with { type: "json" };
import { Actor, system } from "./Actor.ts";
import { Database, lostRace, Writer } from "./database/Database.ts";
import { Dumper } from "./database/Dumper.ts";
import * as Postgres from "./database/Postgres.ts";
import { versions } from "./database/schema/index.ts";
import { announcement } from "./database/TableChanges.ts";
import { commit } from "./Ground.ts";
import * as Migrations from "./Migrations.ts";
import { audit, operation } from "./Operation.ts";
import { directory as attachments } from "./stores/Storage.ts";
import * as Variables from "./Variables.ts";
import { cameFrom, latest, nameOf, type Version } from "./VersionHistory.ts";

/** So many of these backups are kept. */
const mostKept = 3;

/** What runs here. */
const own = Effect.map(commit, (of): Version => ({ version: packageJson.version, commit: of }));

/** The version could not be changed, and everything is as it was. */
export class Unchanged extends Data.TaggedError("Unchanged")<{
  readonly to: string;
  readonly cause: Cause.Cause<unknown>;
}> {}

/** There is nothing that one could go back to. */
export class NoWayBack extends Data.TaggedError("NoWayBack")<{ readonly backup: string | null }> {}

const backups = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.join(yield* Variables.dataDirectory.config, "backups");
});

/** Gives all files of a directory a second name in another, if that does not have them. */
const linkAll = Effect.fnUntraced(function* (from: string, to: string) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const lacking = Array.difference(yield* files.readDirectory(from), yield* files.readDirectory(to));
  yield* Effect.forEach(
    lacking,
    (name) => {
      const [source, target] = [path.join(from, name), path.join(to, name)];
      return files.link(source, target).pipe(
        // It can be removed while the others are linked.
        Effect.catchReason("PlatformError", "NotFound", () => Effect.void),
        // Not every file system knows second names.
        Effect.catch(() => files.copyFile(source, target)),
      );
    },
    { concurrency: 16, discard: true },
  );
});

/** Makes a backup of everything as it is now, and answers its name. It is gone again if what follows fails. */
const backUp = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const name = String.replace(/\.tar$/, "")(archiveOf(yield* DateTime.now));
  const place = path.join(yield* backups, name);
  yield* Effect.acquireRelease(
    files.makeDirectory(path.join(place, "attachments"), { recursive: true, mode: 0o700 }),
    (_, exit) =>
      Exit.isFailure(exit) ? Effect.orDie(files.remove(place, { recursive: true, force: true })) : Effect.void,
  );
  yield* Dumper.use(({ dump }) => dump(path.join(place, "database.dump")));
  yield* linkAll(yield* attachments, path.join(place, "attachments"));
  return name;
});

/** Removes the oldest backups if there are too many. What came before is done, whether that succeeds or not. */
const prune = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* backups;
  // Their names tell when they were made. What has another name is not one of them.
  const made = Array.filter(yield* files.readDirectory(directory), (name) => Option.isSome(madeAtOf(`${name}.tar`)));
  yield* Effect.forEach(
    Array.drop(Array.sort(made, Order.flip(Order.String)), mostKept),
    (name) => files.remove(path.join(directory, name), { recursive: true }),
    {
      discard: true,
    },
  );
}).pipe(Effect.catchTag("PlatformError", (error) => Effect.logWarning("Old backups could not be removed", error)));

/** Everyone can go on reading. Whoever wants to write waits until the transaction ends. */
const writersWait = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    do $$ begin
      execute (
        select 'lock table ' || string_agg(format('%I.%I', schemaname, tablename), ', ') || ' in exclusive mode'
        from pg_tables where schemaname !~ '^pg_' and schemaname <> 'information_schema'
      );
    end $$
  `.pipe(sql.withTransaction, Effect.retry({ while: lostRace, times: 5 }));
});

/**
 * Ends what others are in the middle of, as they would go on with it in tables that they do not know. They are told of
 * a failure, and whatever has to be done is done again by the new version.
 */
const writersEnd = SqlClient.SqlClient.use(
  (sql) => sql`
    select pg_terminate_backend(pid) from pg_stat_activity
    where datname = current_database() and application_name = ${Postgres.applicationName}
      and xact_start is not null and pid <> pg_backend_pid()
  `,
);

const record = (values: typeof versions.$inferInsert) =>
  Effect.flatMap(Writer, (writer) => writer.insert(versions).values(values));

/**
 * Makes the tables, or brings them up to date with a backup before: those of wsctl, and those of its plugins. Forgets what
 * is kept of the modules that are named, whose plugins are gone. Answers what has happened, or nothing if there was nothing
 * to come from or nothing to do.
 */
export const upgrade = Effect.fn("Versions.upgrade")(function* (named: ReadonlyArray<string>) {
  const sql = yield* SqlClient.SqlClient;
  const { transaction } = yield* Database;
  const running = yield* own;
  const to = nameOf(running);
  const isRunning = ({ commit: of, version }: Version) =>
    version === running.version && (of === running.commit || of === null || running.commit === null);

  return yield* Effect.gen(function* () {
    // Of two that begin at the same time, the second finds everything done.
    yield* sql`select pg_advisory_xact_lock(hashtext('wsctl'))`;
    const { applied, pending } = yield* Migrations.progress;
    if (applied === 0) {
      yield* Migrations.run(named);
      yield* transaction(record(running));
      return Option.none();
    }
    const isDone = Array.isReadonlyArrayEmpty([...pending, ...named]);
    if (isDone && Option.exists(Array.head(yield* latest), isRunning)) return Option.none();

    yield* writersWait;
    const backup = yield* backUp;
    const forgotten = yield* Migrations.run(named);
    const [before] = yield* latest;
    const from = before === undefined ? null : cameFrom(before, running);
    yield* operation(
      Effect.gen(function* () {
        yield* record({ ...running, backup });
        yield* audit({ _tag: "VersionChanged", from, to, backup });
        yield* Effect.forEach(forgotten, ({ kind, name }) => audit({ _tag: "RecordDeleted", record: kind, name }));
      }),
    ).pipe(Effect.provideService(Actor, system));
    yield* writersEnd;
    yield* sql.unsafe(announcement);
    return Option.some({ from, to, backup });
  }).pipe(
    sql.withTransaction,
    Effect.scoped,
    Effect.catchCause((cause) => Effect.fail(new Unchanged({ to, cause }))),
    Effect.tap(Option.match({ onNone: () => Effect.void, onSome: () => prune })),
  );
});

/** The last update: of which version it was, from which one, and what everything was like before it. */
export const wayBack = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const [last, before] = yield* Effect.orDie(latest);
  const backup = last?.backup ?? null;
  if (
    last === undefined ||
    backup === null ||
    !(yield* files.exists(path.join(yield* backups, backup, "database.dump")))
  )
    return yield* new NoWayBack({ backup });
  return { backup, at: last.at, to: before === undefined ? null : nameOf(before), of: nameOf(last) };
}).pipe(Effect.withSpan("Versions.wayBack"));

/** Puts back what a backup has. Answers the name of another one, which has what was there until now. */
export const goBack = Effect.fn("Versions.goBack")(
  function* (backup: string) {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* backups;
    const inUse = yield* attachments;
    const kept = path.join(directory, backup, "attachments");
    const replaced = yield* backUp;
    // The files come first: as long as the database is the one of now, nobody asks for them.
    yield* linkAll(kept, inUse);
    yield* Dumper.use(({ restore }) => restore(path.join(directory, backup, "database.dump")));
    const surplus = Array.difference(
      yield* files.readDirectory(path.join(directory, replaced, "attachments")),
      yield* files.readDirectory(kept),
    );
    yield* Effect.forEach(surplus, (name) => files.remove(path.join(inUse, name), { force: true }), {
      concurrency: 16,
      discard: true,
    });
    return replaced;
  },
  Effect.scoped,
  Effect.tap(() => prune),
);
