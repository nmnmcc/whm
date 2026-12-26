/**
 * Where the files of each kind lie, and how they get from one store to
 * another. A file is written into the home of its kind, and read and removed
 * where its record says that it lies; nothing else in wsctl knows which store
 * that is.
 *
 * A file that moves is copied first, then its record follows, and only then
 * is the old copy removed. A move that breaks off leaves at most a copy that
 * nothing refers to, which the daily sweep removes.
 */
import { and, count, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import {
  Array,
  DateTime,
  Duration,
  Effect,
  Equivalence,
  HashSet,
  Number,
  Option,
  Record,
  Result,
  Schema,
  Stream,
  String,
  Struct,
} from "effect";

import type { StoreId } from "#domain/Ids";
import { LookFileKind } from "#domain/Look";
import type { Settings } from "#domain/Settings";
import {
  type Bucket,
  FileKind,
  type FilesView,
  type Homes,
  type StoreEdit,
  type StoreInput,
  type StoreView,
} from "#domain/Stores";

import { Database, Writer } from "../database/Database.ts";
import * as tables from "../database/schema/index.ts";
import { Jobs } from "../Jobs.ts";
import { refuse } from "../Ledger.ts";
import { ModuleError, refused, unreachable } from "../modules/ModuleError.ts";
import { asked, audit, first, known, office, operation } from "../Operation.ts";
import { Vault } from "../security/Vault.ts";
import * as SettingsStore from "../Settings.ts";
import { type Listed, type Place, Storage } from "./Storage.ts";

/** A file as its record knows it: by its name, and by the store in which it lies, or none for the machine itself. */
export interface Kept {
  readonly storedAs: string;
  readonly storeId: StoreId | null;
}

const {
  attachments,
  customerFiles,
  downloads,
  fileHomes,
  formerFiles,
  pictures,
  portraits,
  projectFiles,
  quoteFiles,
  sendingFiles,
  stores,
  templateFiles,
} = tables;

/** The tables whose rows are files of a kind. Projects and quotes keep theirs as the desk does. The files of the look are in the settings. */
type Recorded = Exclude<FileKind, "look">;
type Table =
  | typeof attachments
  | typeof projectFiles
  | typeof quoteFiles
  | typeof sendingFiles
  | typeof templateFiles
  | typeof downloads
  | typeof formerFiles
  | typeof pictures
  | typeof customerFiles
  | typeof portraits;
const records: { readonly [kind in Recorded]: ReadonlyArray<Table> } = {
  attachments: [attachments, sendingFiles, projectFiles, quoteFiles],
  mails: [templateFiles],
  downloads: [downloads, formerFiles],
  pictures: [pictures],
  accounts: [customerFiles],
  portraits: [portraits],
};

const isRecorded = (kind: FileKind): kind is Recorded => kind !== "look";

const lookFilesOf = (settings: Settings): ReadonlyArray<readonly [LookFileKind, Kept]> =>
  Array.flatMap(LookFileKind.literals, (kind) => {
    const file = settings.lookFiles[kind];
    return file === null ? [] : [[kind, file] as const];
  });

const bucketOf = Effect.fnUntraced(function* (id: StoreId) {
  const { read } = yield* Database;
  const { secretKey, ...store } = yield* asked(
    first(read.select().from(stores).where(eq(stores.id, id)).pipe(Effect.orDie)),
  );
  return { ...store, secretKey: yield* Vault.use((vault) => vault.open("store", secretKey)) } satisfies Bucket;
});

/** The place of a store, or the machine itself without one. Files refer to stores that are there. */
export const placeOf = Effect.fnUntraced(function* (storeId: StoreId | null) {
  const storage = yield* Storage;
  return storeId === null ? storage.disk : storage.bucket(yield* Effect.orDie(bucketOf(storeId)));
});

/** A folder of its own in a store, under its prefix, where the files of wsctl never lie. */
export const within = Effect.fnUntraced(function* (storeId: StoreId, folder: string) {
  const { prefix, ...bucket } = yield* bucketOf(storeId);
  const storage = yield* Storage;
  return storage.bucket({
    ...bucket,
    prefix: Array.join(Array.filter([String.replace(/\/+$/u, "")(prefix), folder], String.isNonEmpty), "/"),
  });
});

/** The store into which new files of a kind go. */
export const homeOf = (kind: FileKind) =>
  Database.use(({ read }) =>
    read.select({ storeId: fileHomes.storeId }).from(fileHomes).where(eq(fileHomes.kind, kind)),
  ).pipe(
    Effect.orDie,
    Effect.map((rows) => Option.getOrNull(Option.map(Array.head(rows), Struct.get("storeId")))),
  );

const isModuleError = Schema.is(ModuleError);

/** A store that failed is no rule of wsctl: the operator learns of it from the log, and jobs try again. */
const dying = <A, E, R>(effect: Effect.Effect<A, E | ModuleError, R>): Effect.Effect<A, E, R> =>
  // oxlint-disable-next-line effecttsgo/catch-conditional-refail-to-catch-if -- Of errors that are a parameter, `catchIf` cannot say which remain.
  Effect.catch(effect, (error) => (isModuleError(error) ? Effect.die(error) : Effect.fail(error)));

/** Writes a file, and answers how large it is. */
export const write = <E, R>({ storeId, storedAs }: Kept, content: Stream.Stream<Uint8Array, E, R>) =>
  Effect.flatMap(placeOf(storeId), (place) => dying(place.write(storedAs, content)));

/** Writes a file where files of its kind go, and tells where that is and how large it is. */
export const keep = Effect.fn("Stores.keep")(function* <E, R>(
  kind: FileKind,
  storedAs: string,
  content: Stream.Stream<Uint8Array, E, R>,
) {
  const storeId = yield* homeOf(kind);
  return { size: yield* write({ storeId, storedAs }, content), storeId };
});

/** What a file holds. */
export const contentOf = ({ storeId, storedAs }: Kept) =>
  Stream.unwrap(Effect.map(placeOf(storeId), (place) => place.read(storedAs))).pipe(Stream.orDie);

/** What a file holds, as a stream that needs nothing more, such as an answer takes it. */
export const opened = (file: Kept) =>
  Effect.map(Effect.context<Database | Storage | Vault>(), (services) =>
    Stream.provideContext(contentOf(file), services),
  );

/** Looks whether a file is in its store, as its record says. */
export const check = Effect.fn("Stores.check")(function* ({ storeId, storedAs }: Kept) {
  const place = yield* placeOf(storeId);
  yield* Stream.runHead(place.read(storedAs));
});

/** Removes a file, if it is there. */
export const discard = ({ storeId, storedAs }: Kept) =>
  Effect.flatMap(placeOf(storeId), (place) => dying(place.remove(storedAs)));

const sameBytes = Array.makeEquivalence(Equivalence.strictEqual<number>());

/** The file of every trial, so that one that breaks off leaves nothing that the next does not remove. */
const tried = "wsctl-trial";

/** Writes, reads, lists and removes a file of its own, so that a store that does not work is not taken. */
export const trial = Effect.fn("Stores.trial")(function* (place: Place) {
  const written = new TextEncoder().encode("wsctl tries whether it can keep files here.");
  yield* place.write(tried, Stream.succeed(written));
  const read = yield* Stream.mkUint8Array(place.read(tried));
  if (!sameBytes([...read], [...written])) {
    yield* Effect.ignore(place.remove(tried));
    return yield* refused("What was read was not what had been written.");
  }
  yield* Stream.runDrain(Stream.take(place.list, 1));
  return yield* place.remove(tried);
});

interface Counted {
  readonly kind: FileKind;
  readonly storeId: StoreId | null;
  readonly files: number;
}

/** How many files of each kind lie in each store, the machine itself as `null`. */
const counted = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* office;
  const ofTable = (kind: Recorded, table: Table) =>
    read
      .select({ storeId: table.storeId, files: count() })
      .from(table)
      .where(isNotNull(table.storedAs))
      .groupBy(table.storeId)
      .pipe(Effect.orDie, Effect.map(Array.map(({ files, storeId }): Counted => ({ kind, storeId, files }))));
  const kinds: ReadonlyArray<Recorded> = Array.filter(FileKind.literals, isRecorded);
  const rows = yield* Effect.all(
    Array.flatMap(kinds, (kind) => Array.map(records[kind], (table) => ofTable(kind, table))),
    { concurrency: "unbounded" },
  );
  const look = Array.map(lookFilesOf(settings), ([, { storeId }]): Counted => ({ kind: "look", storeId, files: 1 }));
  return [...Array.flatten(rows), ...look];
});

/** How many files there are of all kinds. */
export const total = Effect.map(counted, (rows) => Number.sumAll(Array.map(rows, Struct.get("files"))));

export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read
    .select({
      id: stores.id,
      name: stores.name,
      endpoint: stores.endpoint,
      region: stores.region,
      bucket: stores.bucket,
      prefix: stores.prefix,
      pathStyle: stores.pathStyle,
      accessKey: stores.accessKey,
    })
    .from(stores)
    .orderBy(stores.name)
    .pipe(Effect.orDie);
  const homes = yield* read.select().from(fileHomes).pipe(Effect.orDie);
  const files = yield* counted;
  const homeOfKind = (kind: FileKind) =>
    Option.getOrNull(
      Option.map(
        Array.findFirst(homes, (home) => home.kind === kind),
        Struct.get("storeId"),
      ),
    );
  return {
    stores: Array.map(found, (store): StoreView => ({
      ...store,
      files: Array.reduce(files, 0, (sum, row) => (row.storeId === store.id ? sum + row.files : sum)),
    })),
    kinds: Array.map(FileKind.literals, (kind) => {
      const home = homeOfKind(kind);
      const ofKind = Array.filter(files, (row) => row.kind === kind);
      return {
        kind,
        home,
        files: Array.reduce(ofKind, 0, (sum, row) => sum + row.files),
        elsewhere: Array.reduce(ofKind, 0, (sum, row) => (row.storeId === home ? sum : sum + row.files)),
      };
    }),
  } satisfies FilesView;
}).pipe(Effect.withSpan("Stores.view"));

/** Asks for a move of the files of a kind that do not lie in its home. One that is under way follows the home as it is. */
const orderMove = (kind: FileKind) => Jobs.use((jobs) => jobs.offer({ _tag: "Move", kind }, { id: `move:${kind}` }));

export const add = Effect.fn("Stores.add")(function* ({ name, ...bucket }: StoreInput) {
  const storage = yield* Storage;
  yield* trial(storage.bucket(bucket));
  const secretKey = yield* Vault.use((vault) => vault.seal("store", bucket.secretKey));
  return yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { id } = yield* known(
        first(
          writer
            .insert(stores)
            .values({ ...bucket, name, secretKey })
            .returning({ id: stores.id }),
        ),
      );
      yield* audit({ _tag: "RecordSaved", record: "store", name });
      return id;
    }),
  );
});

export const edit = Effect.fn("Stores.edit")(function* (id: StoreId, { name, secretKey, ...reach }: StoreEdit) {
  const storage = yield* Storage;
  const before = yield* bucketOf(id);
  const bucket = { ...before, ...reach, secretKey: secretKey ?? before.secretKey };
  yield* trial(storage.bucket(bucket));
  const sealed = yield* Vault.use((vault) => vault.seal("store", bucket.secretKey));
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* asked(
        first(
          writer
            .update(stores)
            .set({ ...reach, name, secretKey: sealed })
            .where(eq(stores.id, id))
            .returning({ id: stores.id }),
        ),
      );
      yield* audit({ _tag: "RecordSaved", record: "store", name });
    }),
  );
});

/** Removes a store in which no file lies and into which none goes. */
export const remove = Effect.fn("Stores.remove")(function* (id: StoreId) {
  const { settings } = yield* office;
  if (Array.some(lookFilesOf(settings), ([, file]) => file.storeId === id)) return yield* refuse("in_use");
  const writer = yield* Writer;
  const { name } = yield* asked(first(writer.delete(stores).where(eq(stores.id, id)).returning({ name: stores.name })));
  return yield* audit({ _tag: "RecordDeleted", record: "store", name });
});

/** Says where the files of each kind go from now on, and has those that lie elsewhere follow. */
export const saveHomes = Effect.fn("Stores.saveHomes")(function* (homes: Homes) {
  const writer = yield* Writer;
  const before = yield* writer.select().from(fileHomes).for("update");
  const named = yield* writer.select({ id: stores.id, name: stores.name }).from(stores);
  yield* Effect.forEach(
    FileKind.literals,
    Effect.fnUntraced(function* (kind) {
      const home = homes[kind];
      const was = Option.getOrNull(
        Option.map(
          Array.findFirst(before, (row) => row.kind === kind),
          Struct.get("storeId"),
        ),
      );
      if (home === was) return;
      if (home === null) yield* writer.delete(fileHomes).where(eq(fileHomes.kind, kind));
      else {
        yield* writer
          .insert(fileHomes)
          .values({ kind, storeId: home })
          .onConflictDoUpdate({ target: fileHomes.kind, set: { storeId: home } });
      }
      const store = Option.getOrNull(
        Option.map(
          Array.findFirst(named, (row) => row.id === home),
          Struct.get("name"),
        ),
      );
      yield* audit({ _tag: "FileHomeChanged", fileKind: kind, store });
      yield* orderMove(kind);
    }),
    { discard: true },
  );
});

/** The kinds of which some files lie elsewhere, as after a move that was given up. */
export const astrayKinds = Effect.map(view, ({ kinds }) => Array.filter(kinds, ({ elsewhere }) => elsewhere > 0));

/** Asks again for the moves of all of them, and answers how many files that are. */
export const resume = Effect.gen(function* () {
  const kinds = yield* astrayKinds;
  yield* Effect.forEach(kinds, ({ kind }) => orderMove(kind), { discard: true });
  return Number.sumAll(Array.map(kinds, Struct.get("elsewhere")));
}).pipe(Effect.withSpan("Stores.resume"));

/** A few files at a time, so that each round goes where the home of the kind is then. */
const batch = 20;

/** Files of a kind that do not lie in a store, but for those that could not be moved before. */
const astray = Effect.fnUntraced(function* (kind: FileKind, home: StoreId | null, skipped: ReadonlyArray<string>) {
  if (!isRecorded(kind)) {
    const { settings } = yield* office;
    return Array.take(
      Array.filter(
        Array.map(lookFilesOf(settings), ([, file]) => file),
        ({ storeId, storedAs }) => storeId !== home && !Array.contains(skipped, storedAs),
      ),
      batch,
    );
  }
  const { read } = yield* Database;
  const rows = yield* Effect.forEach(records[kind], (table: Table) =>
    read
      .select({ storedAs: table.storedAs, storeId: table.storeId })
      .from(table)
      .where(
        and(
          isNotNull(table.storedAs),
          sql`${table.storeId} is distinct from ${home}`,
          Array.isReadonlyArrayNonEmpty(skipped) ? notInArray(table.storedAs, [...skipped]) : undefined,
        ),
      )
      .limit(batch)
      .pipe(Effect.orDie),
  );
  return Array.take(
    Array.filterMap(Array.flatten(rows), ({ storeId, storedAs }) =>
      storedAs === null ? Result.failVoid : Result.succeed({ storedAs, storeId }),
    ),
    batch,
  );
});

/** Has the record of a file say that it lies in its new store, if it still says where the file was copied from. */
const settle = (kind: FileKind, { storeId, storedAs }: Kept, home: StoreId | null) =>
  // Nothing that the rules forbid stands against it: the home of a kind is not removed.
  operation(
    Effect.gen(function* () {
      if (!isRecorded(kind)) {
        const isIt = (file: Kept | null): file is Kept =>
          file !== null && file.storedAs === storedAs && file.storeId === storeId;
        const before = yield* SettingsStore.change((settings) => ({
          ...settings,
          lookFiles: Record.map(settings.lookFiles, (file) => (isIt(file) ? { ...file, storeId: home } : file)),
        }));
        return Array.some(Record.values(before.lookFiles), isIt);
      }
      const writer = yield* Writer;
      // A name is in one record only, so at most one of the tables has it.
      const rows = yield* Effect.forEach(records[kind], (table: Table) =>
        writer
          .update(table)
          .set({ storeId: home })
          .where(and(eq(table.storedAs, storedAs), sql`${table.storeId} is not distinct from ${storeId}`))
          .returning({ storedAs: table.storedAs }),
      );
      return Array.isReadonlyArrayNonEmpty(Array.flatten(rows));
    }),
  ).pipe(Effect.orDie);

const moveOne = Effect.fnUntraced(function* (kind: FileKind, file: Kept, home: StoreId | null) {
  const from = yield* placeOf(file.storeId);
  const to = yield* placeOf(home);
  yield* to.write(file.storedAs, from.read(file.storedAs));
  // A record that changed meanwhile keeps its file where it is. The copy is for the sweep.
  if (!(yield* settle(kind, file, home))) return;
  yield* Effect.catch(from.remove(file.storedAs), ({ detail }) =>
    Effect.logWarning("A file was moved, but its copy in the old place stays", { name: file.storedAs, detail }),
  );
});

interface Moving {
  readonly moved: number;
  readonly failed: ReadonlyArray<{ readonly storedAs: string; readonly detail: string }>;
  /** Whether no file was left to move. */
  readonly isOver: boolean;
}

/** Moves some files of a kind into its home, and tells whether any were left to move. */
const round = Effect.fnUntraced(function* (kind: FileKind, { failed, moved }: Moving) {
  const home = yield* homeOf(kind);
  const files = yield* astray(kind, home, Array.map(failed, Struct.get("storedAs")));
  const results = yield* Effect.forEach(files, (file) =>
    Effect.result(Effect.mapError(moveOne(kind, file, home), ({ detail }) => ({ storedAs: file.storedAs, detail }))),
  );
  return {
    moved: moved + Array.getSuccesses(results).length,
    failed: [...failed, ...Array.getFailures(results)],
    isOver: !Array.isReadonlyArrayNonEmpty(files),
  };
});

/** Moves the files of a kind into its home, as far as they can go. Those that could not are tried again later. */
export const move = Effect.fn("Stores.move")(function* (kind: FileKind) {
  let moving: Moving = { moved: 0, failed: [], isOver: false };
  while (!moving.isOver) moving = yield* round(kind, moving);
  const { failed, moved } = moving;
  if (moved > 0) yield* operation(audit({ _tag: "FilesMoved", fileKind: kind, files: moved }));
  return yield* Option.match(Array.head(failed), {
    onNone: () => Effect.void,
    onSome: ({ detail }) => unreachable(`${failed.length} files could not be moved. The first: ${detail}`),
  });
});

/** In what the sweep looks for: names that wsctl gives to files. */
const isOwnName = (name: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(name);

/** The names among some that a record refers to, in whichever store. */
const referred = Effect.fnUntraced(function* (names: ReadonlyArray<string>) {
  const { read } = yield* Database;
  const { settings } = yield* office;
  const found = yield* Effect.forEach(Array.flatten(Record.values(records)), (table: Table) =>
    read
      .select({ storedAs: table.storedAs })
      .from(table)
      .where(inArray(table.storedAs, [...names]))
      .pipe(Effect.orDie),
  );
  return HashSet.fromIterable([
    ...Array.filterMap(Array.flatten(found), ({ storedAs }) =>
      storedAs === null ? Result.failVoid : Result.succeed(storedAs),
    ),
    ...Array.map(lookFilesOf(settings), ([, { storedAs }]) => storedAs),
  ]);
});

/**
 * The files in a place that no record refers to, such as those of deleted
 * accounts. One that was just written may have no record yet.
 */
const unusedIn = (place: Place) =>
  DateTime.now.pipe(
    Effect.map((now) => {
      const then = DateTime.subtractDuration(now, Duration.days(1));
      return place.list.pipe(
        Stream.filter(({ modified, name }: Listed) => isOwnName(name) && DateTime.isLessThan(modified, then)),
        Stream.map(Struct.get("name")),
        Stream.grouped(1000),
        Stream.mapEffect((names) =>
          Effect.map(referred(names), (used) => Array.filter(names, (name) => !HashSet.has(used, name))),
        ),
      );
    }),
    Stream.unwrap,
  );

/**
 * Goes through the unused files on the machine and in every store, and answers how many there are. A store that fails
 * does not keep the others from being gone through.
 */
const throughUnused = Effect.fnUntraced(function* (
  does: (place: Place, names: ReadonlyArray<string>) => Effect.Effect<unknown, ModuleError>,
) {
  const { read } = yield* Database;
  const ids = yield* read.select({ id: stores.id }).from(stores).pipe(Effect.orDie);
  const results = yield* Effect.forEach([null, ...Array.map(ids, Struct.get("id"))], (id) =>
    Effect.gen(function* () {
      const place = yield* placeOf(id);
      return yield* Stream.runFoldEffect(
        unusedIn(place),
        () => 0,
        (sum, names) => Effect.as(does(place, names), sum + names.length),
      );
    }).pipe(Effect.result),
  );
  return yield* Option.match(Array.head(Array.getFailures(results)), {
    onNone: () => Effect.succeed(Number.sumAll(Array.getSuccesses(results))),
    onSome: Effect.fail,
  });
});

/** How many files no record refers to. */
export const unused = throughUnused(() => Effect.void).pipe(Effect.withSpan("Stores.unused"));

/** Removes the files that no record refers to, and answers how many there were. */
export const sweep = throughUnused((place, names) => Effect.forEach(names, place.remove, { discard: true })).pipe(
  Effect.withSpan("Stores.sweep"),
);
