/**
 * Copies of everything that wsctl keeps, made once a day where the operator
 * says, and kept there for as many days as they choose.
 *
 * A copy is one tar archive. `database.dump` holds the database as `pg_dump`
 * writes it in its custom format, with everything in it, also the secrets
 * that are sealed with `WSCTL_SECRET_KEY`, but not that key. `attachments/` holds
 * the files that lie on the machine. Those in buckets are not in it.
 */
import { eq } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, FileSystem, Option, Order, Path, Stream, Struct } from "effect";
import { Tar } from "effect/encoding";

import {
  type BackupPlan,
  type BackupView,
  type CopyName,
  type CopyView,
  madeAtOf,
  nameOf,
  type Target,
} from "#domain/Backups";
import { NotFound, Refused } from "#domain/Errors";

import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import { Dumper } from "./database/Dumper.ts";
import { backupPlan, stores } from "./database/schema/index.ts";
import { Jobs } from "./Jobs.ts";
import { throughout } from "./Lease.ts";
import { asked, audit, first, Office, operation } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";
import { Sftp } from "./stores/Sftp.ts";
import { type Place, Storage } from "./stores/Storage.ts";
import * as Stores from "./stores/Stores.ts";

/** How long a copy is kept unless the operator says otherwise. */
const usualDays = 14;

/** The plan as it is stored, if there is one. */
const stored = Database.use(({ read }) => read.select().from(backupPlan)).pipe(Effect.orDie, Effect.map(Array.head));

const targetOf = ({ sftp, storeId }: typeof backupPlan.$inferSelect): Target | null =>
  storeId !== null ? { _tag: "Bucket", storeId } : sftp;

export const view = Effect.map(
  stored,
  Option.match({
    onNone: (): BackupView => ({ target: null, keepDays: usualDays, publicKey: null }),
    onSome: (plan): BackupView => ({ target: targetOf(plan), keepDays: plan.keepDays, publicKey: plan.publicKey }),
  }),
).pipe(Effect.withSpan("Backups.view"));

/** A copy is asked for once a day, when the daily work is done. Neither takes as long every day. */
const patience = Duration.hours(26);

/** When the last copy was made, and whether there should have been one since. Nothing while they have nowhere to go. */
export const state = Effect.gen(function* () {
  const { now } = yield* Office;
  return Option.getOrNull(
    Option.map(
      Option.filter(yield* stored, (plan) => targetOf(plan) !== null),
      ({ madeAt, savedAt }) => ({
        madeAt,
        isLate: DateTime.isLessThan(DateTime.max(savedAt, madeAt ?? savedAt), DateTime.subtractDuration(now, patience)),
      }),
    ),
  );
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
  if (target._tag === "Sftp") return `sftp://${target.user}@${target.host}:${target.port}/${target.directory}`;
  const { read } = yield* Database;
  const { name } = yield* asked(
    first(read.select({ name: stores.name }).from(stores).where(eq(stores.id, target.storeId)).pipe(Effect.orDie)),
  );
  return name;
});

/** Says where the copies go and for how long they stay, once wsctl has written, read, listed and removed a file there. */
export const save = Effect.fn("Backups.save")(function* ({ keepDays, target }: BackupPlan) {
  if (target !== null) yield* Stores.trial(yield* placeOf(target));
  const where = yield* whereOf(target);
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now } = yield* Office;
      const values = {
        storeId: target?._tag === "Bucket" ? target.storeId : null,
        sftp: target?._tag === "Sftp" ? target : null,
        keepDays,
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
  const { target } = yield* view;
  if (target !== null) yield* Jobs.use((jobs) => jobs.offer({ _tag: "Backup" }, { id: "backup" }));
}).pipe(Effect.withSpan("Backups.order"));

/** Whoever unpacks a copy is the only one on that machine who can read it. */
const ownersOnly = { mode: 0o600 };

/** What a copy is called until it is whole. Only one is made at a time, and takes the place of one that broke off. */
const draft = "wsctl-unfinished.tar";

/**
 * Makes a copy of everything. It is noted as soon as it is there: whatever becomes of the old ones, which are removed
 * after it, is no reason to make another.
 */
export const make = Effect.gen(function* () {
  const plan = yield* stored;
  const target = Option.getOrNull(Option.map(plan, targetOf));
  if (Option.isNone(plan) || target === null) return;
  const place = yield* placeOf(target);
  const { disk } = yield* Storage;
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const madeAt = yield* DateTime.now;
  const name = nameOf(madeAt);
  const size = yield* Effect.scoped(
    Effect.gen(function* () {
      const dump = path.join(yield* Effect.orDie(files.makeTempDirectoryScoped()), "database.dump");
      yield* Dumper.use((dumper) => dumper.dump(dump));
      const { size: dumped } = yield* Effect.orDie(files.stat(dump));
      // Files that come later are in the next copy, and those that are gone by then are left out.
      const onDisk = yield* Stream.runCollect(disk.list);
      const entries = Stream.concat(
        Stream.make(Tar.fileStream("database.dump", Number(dumped), Stream.orDie(files.stream(dump)), ownersOnly)),
        Stream.map(Stream.fromIterable(onDisk), (file) =>
          Tar.fileStream(`attachments/${file.name}`, file.size, disk.read(file.name), ownersOnly),
        ),
      );
      return yield* place.write(name, Stream.orDie(Stream.pipeThroughChannel(entries, Tar.encode())), draft);
    }),
  );
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer.update(backupPlan).set({ madeAt });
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

/** Removes the copies that are older than the plan keeps them. The newest stays in any case. */
export const prune = Effect.gen(function* () {
  const { keepDays, target } = yield* view;
  if (target === null) return;
  const place = yield* placeOf(target);
  const until = DateTime.subtractDuration(yield* DateTime.now, Duration.days(keepDays));
  yield* Effect.forEach(
    Array.filter(Array.drop(yield* copiesIn(place), 1), ({ madeAt }) => DateTime.isLessThan(madeAt, until)),
    ({ name }) => place.remove(name),
    { discard: true },
  );
}).pipe(Effect.withSpan("Backups.prune"));

/** The copies where they go now. They are asked for each time, as they lie elsewhere. */
export const copies = Effect.gen(function* () {
  yield* beyond;
  const { target } = yield* view;
  return target === null ? [] : yield* copiesIn(yield* placeOf(target));
}).pipe(Effect.withSpan("Backups.copies"));

/** A copy to download. Whoever takes one is written down, as it holds everything. */
export const copy = Effect.fn("Backups.copy")(function* (name: CopyName) {
  yield* beyond;
  const { target } = yield* view;
  if (target === null) return yield* new NotFound();
  const place = yield* placeOf(target);
  if (!Array.some(yield* copiesIn(place), (there) => there.name === name)) return yield* new NotFound();
  yield* operation(audit({ _tag: "BackupTaken", name }));
  return place.read(name);
});
