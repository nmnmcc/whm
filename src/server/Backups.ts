/**
 * Copies of everything that wsctl keeps, made once a day where the operator
 * says, and kept there for as many days as they choose.
 *
 * Each copy is read again as soon as it is written, and is only one if that is
 * what was written. How it went is kept for as long as the copy is, and so is
 * how it went where none came of it.
 *
 * A copy is one tar archive. `database.dump` holds the database as `pg_dump`
 * writes it in its custom format, with everything in it, also the secrets
 * that are sealed with `WSCTL_SECRET_KEY`, but not that key. `attachments/` holds
 * the files that lie on the machine. Those in buckets are not in it.
 */
import { and, eq, lt, ne, sql } from "drizzle-orm";
import {
  Array,
  DateTime,
  Duration,
  Effect,
  Exit,
  FileSystem,
  Number,
  Option,
  Order,
  Path,
  Schema,
  Stream,
  Struct,
} from "effect";
import { Tar } from "effect/encoding";

import {
  type BackupPlan,
  type BackupRun,
  BackupStep,
  type BackupView,
  type CopyName,
  type CopyView,
  madeAtOf,
  nameOf,
  StepTaken,
  type Target,
} from "#domain/Backups";
import { NotFound, Refused } from "#domain/Errors";
import type { BackupRunId, StoreId } from "#domain/Ids";
import { pageOf, size as pageSize } from "#domain/Page";

import packageJson from "../../package.json" with { type: "json" };
import * as DailyHistory from "./DailyHistory.ts";
import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import { Dumper } from "./database/Dumper.ts";
import { backupPlan, backupRuns, stores } from "./database/schema/index.ts";
import { after } from "./database/Search.ts";
import * as Failures from "./Failures.ts";
import { Jobs } from "./Jobs.ts";
import { isTaken, throughout } from "./Lease.ts";
import { unreachable } from "./modules/ModuleError.ts";
import { asked, audit, first, known, Office, operation } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";
import { Sftp } from "./stores/Sftp.ts";
import { type Place, Storage } from "./stores/Storage.ts";
import * as Stores from "./stores/Stores.ts";
import * as Tally from "./stores/Tally.ts";
import { troubleOf } from "./Trouble.ts";

/** How long a copy is kept unless the operator says otherwise. */
const usualDays = 14;

/** The plan as it is stored, if there is one. */
const stored = Database.use(({ read }) => read.select().from(backupPlan)).pipe(Effect.orDie, Effect.map(Array.head));

const targetOf = ({ sftp, storeId }: typeof backupPlan.$inferSelect): Target | null =>
  storeId !== null ? { _tag: "Bucket", storeId } : sftp;

/** Where the copies go, if they go anywhere. */
const chosen = Effect.map(stored, (plan) => Option.flatMapNullishOr(plan, targetOf));

/** The name of a bucket of the file storage. */
const bucketNamed = Effect.fnUntraced(function* (storeId: StoreId) {
  const { read } = yield* Database;
  const { name } = yield* asked(
    first(read.select({ name: stores.name }).from(stores).where(eq(stores.id, storeId)).pipe(Effect.orDie)),
  );
  return name;
});

const isVerified = sql`(jsonb_array_length(${backupRuns.steps}) = ${BackupStep.literals.length}
  and ${backupRuns.steps} -> -1 -> 'trouble' = 'null'::jsonb)`;
const hasFailed = sql`(${backupRuns.steps} -> -1 -> 'trouble' <> 'null'::jsonb)`;

/** The last copy that was found to be whole. */
const latest = Database.use(({ read }) =>
  read
    .select({ id: backupRuns.id, madeAt: backupRuns.startedAt })
    .from(backupRuns)
    .where(isVerified)
    .orderBy(sql`${backupRuns.id} desc`)
    .limit(1),
).pipe(Effect.orDie, Effect.map(Array.head));

export const view = Effect.gen(function* () {
  // The next time comes by itself.
  yield* beyond;
  const { read } = yield* Database;
  const plan = yield* stored;
  const target = yield* chosen;
  const last = yield* latest;
  const [next] = yield* DailyHistory.times(1);
  return {
    target: Option.getOrNull(target),
    keepDays: Option.match(plan, { onNone: () => usualDays, onSome: Struct.get("keepDays") }),
    restoredOn: Option.getOrNull(Option.flatMapNullishOr(plan, Struct.get("restoredOn"))),
    publicKey: Option.getOrNull(Option.flatMapNullishOr(plan, Struct.get("publicKey"))),
    place: Option.isNone(target)
      ? null
      : target.value._tag === "Sftp"
        ? target.value.host
        : yield* bucketNamed(target.value.storeId),
    madeAt: Option.getOrNull(Option.map(last, Struct.get("madeAt"))),
    nextAt: Option.isNone(target) || next === undefined ? null : next.now,
    failures: yield* read.$count(
      backupRuns,
      and(hasFailed, Option.isNone(last) ? undefined : sql`${backupRuns.id} > ${last.value.id}`),
    ),
  } satisfies BackupView;
}).pipe(Effect.withSpan("Backups.view"));

/** How the copies were made and how it went where none came of it, the latest first. */
export const runs = Effect.fn("Backups.runs")(function* (before?: BackupRunId) {
  // Whether somebody still works on one also changes by itself.
  yield* beyond;
  const { read } = yield* Database;
  const found = yield* read.query.backupRuns.findMany({
    where: { id: after(before) },
    extras: {
      isGoingOn: ({ id }) =>
        sql<boolean>`(${isTaken("backup")} and not exists (select from ${backupRuns} as later where later.id > ${id}))`,
    },
    orderBy: { id: "desc" },
    limit: pageSize + 1,
  });
  return pageOf<BackupRun>(found);
});

/** A copy is asked for once a day, when the daily work is done. Neither takes as long every day. */
const patience = Duration.hours(26);

/** When the last copy was made, and whether there should have been one since. Nothing while they have nowhere to go. */
export const state = Effect.gen(function* () {
  const { now } = yield* Office;
  const plan = Option.filter(yield* stored, (one) => targetOf(one) !== null);
  if (Option.isNone(plan)) return null;
  const { savedAt } = plan.value;
  const madeAt = Option.getOrNull(Option.map(yield* latest, Struct.get("madeAt")));
  return {
    madeAt,
    isLate: DateTime.isLessThan(DateTime.max(savedAt, madeAt ?? savedAt), DateTime.subtractDuration(now, patience)),
  };
}).pipe(Effect.withSpan("Backups.state"));

/** Where the copies lie. */
const placeOf = Effect.fnUntraced(function* (target: Target) {
  if (target._tag === "Bucket") return yield* Stores.within(target.storeId, "backups");
  const plan = yield* stored;
  const sealed = Option.flatMapNullishOr(plan, Struct.get("privateKey"));
  if (Option.isNone(sealed)) return yield* new Refused({ rule: "backup_key_missing" });
  const privateKey = yield* Vault.use((vault) => vault.open("backup", sealed.value));
  return (yield* Sftp).place(target, privateKey);
});

/** A short name of where the copies go, for the log. */
const whereOf = Effect.fnUntraced(function* (target: Target | null) {
  if (target === null) return null;
  return target._tag === "Sftp"
    ? `sftp://${target.user}@${target.host}:${target.port}/${target.directory}`
    : yield* bucketNamed(target.storeId);
});

/** Whether copies could go to a place: writes, reads, lists and removes a file there. */
export const attempt = Effect.fn("Backups.attempt")(function* (target: Target) {
  yield* Stores.trial(yield* placeOf(target));
});

/** Says where the copies go and for how long they stay, once wsctl has tried that place. */
export const save = Effect.fn("Backups.save")(function* ({ keepDays, restoredOn, target }: BackupPlan) {
  if (target !== null) yield* attempt(target);
  const where = yield* whereOf(target);
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now } = yield* Office;
      const values = {
        storeId: target?._tag === "Bucket" ? target.storeId : null,
        sftp: target?._tag === "Sftp" ? target : null,
        keepDays,
        restoredOn,
        savedAt: now,
      };
      yield* writer.insert(backupPlan).values(values).onConflictDoUpdate({ target: backupPlan.id, set: values });
      yield* audit({ _tag: "BackupsPlanned", where, keepDays });
    }),
  );
});

/** Makes a new key for SFTP, and answers the line that the server needs to know. The old key stops working there. */
export const makeKey = Effect.fn("Backups.makeKey")(function* () {
  const { privateKey, publicKey } = yield* (yield* Sftp).makeKey("wsctl");
  const sealed = yield* Vault.use((vault) => vault.seal("backup", privateKey));
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer
        .insert(backupPlan)
        .values({ keepDays: usualDays, privateKey: sealed, publicKey })
        .onConflictDoUpdate({ target: backupPlan.id, set: { privateKey: sealed, publicKey } });
      yield* audit({ _tag: "BackupKeyMade" });
    }),
  );
  return publicKey;
});

/** Asks for a copy, unless one is under way or no place is set up for them. */
export const order = Effect.gen(function* () {
  if (Option.isSome(yield* chosen)) yield* Jobs.use((jobs) => jobs.offer({ _tag: "Backup" }, { id: "backup" }));
}).pipe(Effect.withSpan("Backups.order"));

/** Whoever unpacks a copy is the only one on that machine who can read it. */
const ownersOnly = { mode: 0o600 };

/** What a copy is called until it is whole. Only one is made at a time, and takes the place of one that broke off. */
const draft = "wsctl-unfinished.tar";

type Noted = Partial<Pick<typeof backupRuns.$inferInsert, "attachmentBytes" | "databaseBytes" | "writtenBytes">>;

/** Writes down of a copy that is being made what is known of it by now. */
const note = (id: BackupRunId, noted: Noted) =>
  Database.use(({ transaction }) =>
    transaction(Writer.use((writer) => writer.update(backupRuns).set(noted).where(eq(backupRuns.id, id)))),
  ).pipe(Effect.orDie);

const encodeSteps = Schema.encodeEffect(Schema.fromJsonString(Schema.toCodecJson(Schema.Array(StepTaken))));

/** Does one step of a copy, and writes down how long it took and what stood against it. */
const takes =
  (id: BackupRunId) =>
  <A, E, R>(step: BackupStep, work: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const [took, exit] = yield* Effect.timed(Effect.exit(work));
      const trouble = Exit.isSuccess(exit) ? null : troubleOf(exit.cause);
      const taken = yield* Effect.orDie(encodeSteps([{ step, took: Math.round(Duration.toMillis(took)), trouble }]));
      yield* Effect.orDie(
        Database.use(({ transaction }) =>
          transaction(
            Writer.use((writer) =>
              writer
                .update(backupRuns)
                .set({ steps: sql`${backupRuns.steps} || ${taken}::jsonb` })
                .where(eq(backupRuns.id, id)),
            ),
          ),
        ),
      );
      return yield* exit;
    });

/** Whether a copy is where it was written, and is what was written. One that is not does not stay there. */
const verify = Effect.fnUntraced(
  function* (place: Place, name: CopyName, written: Tally.Total) {
    const read = yield* Tally.make;
    yield* Stream.runDrain(read.through(place.read(name)));
    const { digest, size } = yield* read.total;
    if (size !== written.size || digest !== written.digest) {
      return yield* unreachable("What was read was not what had been written.");
    }
    return undefined;
  },
  (checking, place, name) => Effect.onError(checking, () => Effect.ignore(place.remove(name))),
);

/**
 * Makes a copy of everything. It is noted as soon as it is there: whatever becomes of the old ones, which are removed
 * after it, is no reason to make another.
 */
export const make = Effect.gen(function* () {
  const target = yield* chosen;
  if (Option.isNone(target)) return;
  const { disk } = yield* Storage;
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const startedAt = yield* DateTime.now;
  const name = nameOf(startedAt);
  const { id } = yield* known(
    first(
      Database.use(({ transaction }) =>
        transaction(
          Writer.use((writer) =>
            writer
              .insert(backupRuns)
              .values({ name, startedAt, version: packageJson.version })
              .returning({ id: backupRuns.id }),
          ),
        ),
      ),
    ),
  );
  const step = takes(id);
  const { size } = yield* Effect.scoped(
    Effect.gen(function* () {
      const dump = path.join(yield* Effect.orDie(files.makeTempDirectoryScoped()), "database.dump");
      yield* step(
        "dump",
        Dumper.use((dumper) => dumper.dump(dump)),
      );
      const databaseBytes = globalThis.Number((yield* Effect.orDie(files.stat(dump))).size);
      // Files that come later are in the next copy, and those that are gone by then are left out.
      const onDisk = yield* Stream.runCollect(disk.list);
      yield* note(id, { databaseBytes, attachmentBytes: Number.sumAll(Array.map(onDisk, (file) => file.size)) });
      const entries = Stream.concat(
        Stream.make(Tar.fileStream("database.dump", databaseBytes, Stream.orDie(files.stream(dump)), ownersOnly)),
        Stream.map(Stream.fromIterable(onDisk), (file) =>
          Tar.fileStream(`attachments/${file.name}`, file.size, disk.read(file.name), ownersOnly),
        ),
      );
      const place = yield* step(
        "connect",
        Effect.tap(placeOf(target.value), ({ list }) => Stream.runDrain(Stream.take(list, 1))),
      );
      const written = yield* Tally.make;
      const content = written.through(Stream.orDie(Stream.pipeThroughChannel(entries, Tar.encode())));
      yield* step(
        "write",
        Effect.ensuring(
          place.write(name, content, draft),
          Effect.flatMap(written.size, (writtenBytes) => note(id, { writtenBytes })),
        ),
      );
      const total = yield* written.total;
      yield* step("verify", verify(place, name, total));
      return total;
    }),
  );
  yield* operation(
    Effect.gen(function* () {
      yield* Failures.settle("backup");
      yield* audit({ _tag: "BackupMade", name, size });
      yield* Jobs.use((jobs) => jobs.offer({ _tag: "Prune" }, { id: "prune" }));
    }),
  );
}).pipe(throughout("backup"), Effect.withSpan("Backups.make"));

/** The copies in a place, the newest first. */
const copiesIn = (place: Place) =>
  Effect.map(Stream.runCollect(place.list), (listed) =>
    Array.sort(
      Array.getSomes(
        Array.map(listed, ({ name, size }) =>
          Option.map(madeAtOf(name), (madeAt): CopyView => ({ name, size, madeAt })),
        ),
      ),
      Order.flip(Order.mapInput(DateTime.Order, ({ madeAt }: CopyView) => madeAt)),
    ),
  );

/** For how many days a copy is kept, or nothing if none are made. */
export const keptDays = Effect.map(stored, (plan) =>
  Option.getOrNull(
    Option.map(
      Option.filter(plan, (one) => targetOf(one) !== null),
      Struct.get("keepDays"),
    ),
  ),
);

/** Removes the copies that are older than the plan keeps them, and what is known of them. The newest stays in any case. */
export const prune = Effect.gen(function* () {
  const plan = Option.filter(yield* stored, (one) => targetOf(one) !== null);
  const target = yield* chosen;
  if (Option.isNone(plan) || Option.isNone(target)) return;
  const place = yield* placeOf(target.value);
  const until = DateTime.subtractDuration(yield* DateTime.now, Duration.days(plan.value.keepDays));
  yield* Effect.forEach(
    Array.filter(Array.drop(yield* copiesIn(place), 1), ({ madeAt }) => DateTime.isLessThan(madeAt, until)),
    ({ name }) => place.remove(name),
    { discard: true },
  );
  const last = yield* latest;
  yield* Effect.orDie(
    Database.use(({ transaction }) =>
      transaction(
        Writer.use((writer) =>
          writer
            .delete(backupRuns)
            .where(
              and(lt(backupRuns.startedAt, until), Option.isNone(last) ? undefined : ne(backupRuns.id, last.value.id)),
            ),
        ),
      ),
    ),
  );
}).pipe(Effect.withSpan("Backups.prune"));

/** The copies where they go now. They are asked for each time, as they lie elsewhere. */
export const copies = Effect.gen(function* () {
  yield* beyond;
  const target = yield* chosen;
  return Option.isNone(target) ? [] : yield* copiesIn(yield* placeOf(target.value));
}).pipe(Effect.withSpan("Backups.copies"));

/** A copy to download. Whoever takes one is written down, as it holds everything. */
export const copy = Effect.fn("Backups.copy")(function* (name: CopyName) {
  yield* beyond;
  const target = yield* chosen;
  if (Option.isNone(target)) return yield* new NotFound();
  const place = yield* placeOf(target.value);
  if (!Array.some(yield* copiesIn(place), (there) => there.name === name)) return yield* new NotFound();
  yield* operation(audit({ _tag: "BackupTaken", name }));
  return place.read(name);
});
