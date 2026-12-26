/** Files that customers can have. They stand in the sections of the help, and some are only for who has a product. */
import { and, countDistinct, eq, exists, inArray, isNotNull, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, DateTime, Effect, Option, Predicate, Record, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import {
  type DownloadAccess,
  type DownloadDetails,
  type DownloadEntry,
  type DownloadFigures,
  type DownloadFilter,
  type DownloadInput,
  type DownloadProblem,
  type DownloadRecord,
  formerFor,
} from "#domain/Downloads";
import { NotFound } from "#domain/Errors";
import type { CategoryId, DownloadId, FormerFileId, ServiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { Translated } from "#domain/Translated";
import { type Readers, RunningServiceStatus } from "#domain/Vocabulary";

import { Actor, columns } from "./Actor.ts";
import { sending, type StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { matching, searchableOf } from "./database/Words.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Links } from "./modules/Links.ts";
import { asked, audit, first, inquiry, known, Office, officeWording, operation } from "./Operation.ts";
import { admitted, type Reader, reading, shownSections } from "./Readers.ts";
import { permitted } from "./Staff.ts";
import * as Stores from "./stores/Stores.ts";

const { downloadProducts, downloads, formerFiles, services } = tables;

/** The add-ons of a service, which are services of their own. */
const addons = alias(services, "addons");
/** What such a service belongs to. */
const parents = alias(services, "parents");

const log = Effect.fnUntraced(function* (
  change: Extract<Activity["_tag"], "RecordDeleted" | "RecordSaved">,
  name: Translated,
) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: change, record: "download", name: translate(name) });
});

const fileOf = ({ name, size: bytes }: Pick<typeof downloads.$inferSelect, "name" | "size">) =>
  Predicate.isNull(name) || Predicate.isNull(bytes) ? null : { name, size: bytes };

const withOwners = { products: { columns: { id: true } } } as const;

type Row = typeof downloads.$inferSelect;

const recordOf = (
  {
    access,
    checkedAt,
    problem,
    products,
    ...row
  }: Omit<Row, "searchable" | "storedAs"> & {
    readonly products: ReadonlyArray<Pick<typeof tables.products.$inferSelect, "id">>;
  },
  servicesOf: (id: DownloadId) => number | null,
): DownloadRecord => ({
  ...Struct.pick(row, ["id", "categoryId", "title", "body", "position", "url", "downloads", "updatedAt"]),
  access: access === "Owners" ? { _tag: access, products: Array.map(products, Struct.get("id")) } : { _tag: access },
  file: fileOf(row),
  checked: Predicate.isNull(checkedAt) ? null : { at: checkedAt, problem },
  services: access === "Owners" ? servicesOf(row.id) : null,
});

type Place = Pick<Row, "name" | "size" | "storedAs" | "storeId" | "url">;

/** What of a row comes from what staff enter. A file is found by its name or its address as well. */
const rowOf = Effect.fnUntraced(function* (input: DownloadInput, { name, url }: Pick<Place, "name" | "url">) {
  const { now } = yield* Office;
  return {
    ...Struct.pick(input, ["categoryId", "title", "body", "position"]),
    access: input.access._tag,
    searchable: searchableOf({ ...input, tags: Array.fromNullishOr(name ?? url?.href) }),
    updatedAt: now,
  };
});

const saveOwners = Effect.fnUntraced(function* (downloadId: DownloadId, access: DownloadAccess) {
  const writer = yield* Writer;
  yield* writer.delete(downloadProducts).where(eq(downloadProducts.downloadId, downloadId));
  const products = access._tag === "Owners" ? access.products : [];
  if (Array.isReadonlyArrayNonEmpty(products)) {
    yield* writer.insert(downloadProducts).values(Array.map(products, (productId) => ({ downloadId, productId })));
  }
});

/** Where the file is after a change. Without a new one or an address it stays where it was, if it was here. */
const placeOf = ({ url }: DownloadInput, file: StoredFile | undefined): Option.Option<Place> =>
  file !== undefined
    ? Option.some({ ...file, url: null })
    : Predicate.isNotNull(url)
      ? Option.some({ name: null, size: null, storedAs: null, storeId: null, url })
      : Option.none();

/** A file that has just arrived is there. What another server has is not known before wsctl has asked. */
const unchecked = Effect.map(Office, ({ now }) => ({ storedAs }: Place) => ({
  checkedAt: Predicate.isNull(storedAs) ? null : now,
  problem: null,
}));

export const add = Effect.fn("Downloads.add")(function* (input: DownloadInput, file?: StoredFile) {
  const writer = yield* Writer;
  const found = placeOf(input, file);
  if (Option.isNone(found)) return yield* refuse("download_empty");
  const place = found.value;
  const { id } = yield* known(
    first(
      writer
        .insert(downloads)
        .values({ ...(yield* rowOf(input, place)), ...place, ...(yield* unchecked)(place) })
        .returning({ id: downloads.id }),
    ),
  );
  yield* saveOwners(id, input.access);
  yield* log("RecordSaved", input.title);
  return id;
});

export const edit = Effect.fn("Downloads.edit")(function* (id: DownloadId, input: DownloadInput, file?: StoredFile) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const before = yield* asked(
    first(
      writer
        .select(Struct.pick(downloads, ["name", "size", "storedAs", "storeId", "url"]))
        .from(downloads)
        .where(eq(downloads.id, id))
        .for("update"),
    ),
  );
  const found = placeOf(input, file);
  const { name, size: bytes, storedAs, storeId, url } = before;
  if (Option.isNone(found) && Predicate.isNull(storedAs)) return yield* refuse("download_empty");
  // An address that is as it was needs no new answer.
  const moved = Option.filter(found, (place) => Predicate.isNull(place.url) || place.url.href !== url?.href);
  yield* writer
    .update(downloads)
    .set({
      ...(yield* rowOf(
        input,
        Option.getOrElse(found, () => before),
      )),
      ...(Option.isSome(moved) ? { ...moved.value, ...(yield* unchecked)(moved.value) } : {}),
    })
    .where(eq(downloads.id, id));
  if (
    Option.isSome(moved) &&
    Predicate.isNotNull(name) &&
    Predicate.isNotNull(bytes) &&
    Predicate.isNotNull(storedAs)
  ) {
    const keptUntil = DateTime.add(now, { days: formerFor });
    yield* writer.insert(formerFiles).values({ downloadId: id, name, size: bytes, storedAs, storeId, keptUntil });
  }
  yield* saveOwners(id, input.access);
  return yield* log("RecordSaved", input.title);
});

export const remove = Effect.fn("Downloads.remove")(function* (id: DownloadId) {
  const writer = yield* Writer;
  const { title } = yield* asked(
    first(writer.delete(downloads).where(eq(downloads.id, id)).returning({ title: downloads.title })),
  );
  yield* log("RecordDeleted", title);
});

/** The running services of which a file is, by their product or by one of their running add-ons. */
const ownersOf = Effect.map(Database, ({ read }) => {
  const ofProduct = exists(
    read
      .select({ id: downloadProducts.productId })
      .from(downloadProducts)
      .where(and(eq(downloadProducts.downloadId, downloads.id), eq(downloadProducts.productId, services.productId))),
  );
  // The files of its running add-ons are those of a service as well.
  const ofAddon = exists(
    read
      .select({ id: addons.id })
      .from(addons)
      .innerJoin(downloadProducts, eq(downloadProducts.productId, addons.productId))
      .where(
        and(
          eq(downloadProducts.downloadId, downloads.id),
          eq(addons.parentId, services.id),
          inArray(addons.status, RunningServiceStatus.literals),
        ),
      ),
  );
  return (which: SQL | undefined) =>
    exists(
      read
        .select({ id: services.id })
        .from(services)
        .where(and(which, inArray(services.status, RunningServiceStatus.literals), or(ofProduct, ofAddon))),
    );
});

/** For how many running services customers can have some files. Who may not see services does not learn it. */
const servicesOf = Effect.fnUntraced(function* (ids: ReadonlyArray<DownloadId>) {
  const { read } = yield* Database;
  if (!(yield* permitted)("services")) return () => null;
  const { downloadId, productId } = downloadProducts;
  const found = yield* (
    read
      // Whoever has it by the service and by its add-on has it once.
      .select({ id: downloadId, many: countDistinct(sql`coalesce(${services.parentId}, ${services.id})`) })
      .from(downloadProducts)
      .innerJoin(services, eq(services.productId, productId))
      .leftJoin(parents, eq(parents.id, services.parentId))
      .where(
        and(
          inArray(downloadId, ids),
          inArray(services.status, RunningServiceStatus.literals),
          // An add-on gives nothing as long as what it belongs to does not run.
          or(isNull(services.parentId), inArray(parents.status, RunningServiceStatus.literals)),
        ),
      )
      .groupBy(downloadId)
  );
  return (id: DownloadId) =>
    Option.match(
      Array.findFirst(found, (row) => row.id === id),
      { onNone: () => 0, onSome: ({ many }) => many },
    );
});

/** The files for staff, the newest first. */
export const records = Effect.fn("Downloads.records")(function* ({
  before,
  link,
  place,
  search = "",
  ...where
}: DownloadFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.downloads.findMany({
    where: {
      ...where,
      ...(before === undefined ? {} : { id: { lt: before } }),
      ...(place === undefined
        ? {}
        : { url: { here: { isNull: true as const }, elsewhere: { isNotNull: true as const } }[place] }),
      ...(link === undefined
        ? {}
        : { checkedAt: { isNotNull: true }, problem: { [link === "fine" ? "isNull" : "isNotNull"]: true } }),
      RAW: ({ searchable }: Pick<typeof downloads, "searchable">) =>
        Option.getOrElse(
          Option.map(matching(searchable, search), (match) => match.where),
          () => sql`true`,
        ),
    },
    orderBy: { id: "desc" },
    limit: size + 1,
    with: withOwners,
  });
  const { entries, isLast } = pageOf(found);
  const many = yield* servicesOf(Array.map(entries, Struct.get("id")));
  return { entries: Array.map(entries, (entry) => recordOf(entry, many)), isLast };
});

/** How many files there are, and how many for whom. */
export const figures = Effect.gen(function* () {
  const { read } = yield* Database;
  const access = { Everyone: null, Customers: null, Owners: null, Nobody: null } satisfies Record<
    DownloadAccess["_tag"],
    null
  >;
  return {
    all: yield* read.$count(downloads),
    access: yield* Effect.all(Record.map(access, (_, name) => read.$count(downloads, eq(downloads.access, name)))),
  } satisfies DownloadFigures;
}).pipe(Effect.withSpan("Downloads.figures"));

/** Those that have had their time are deleted with the rest of what has no use any more. */
const still = Effect.map(Office, ({ now }) => ({ keptUntil: { gt: now } }));

export const record = Effect.fn("Downloads.record")(function* (id: DownloadId) {
  const { read } = yield* Database;
  const { former, ...found } = yield* asked(
    read.query.downloads.findFirst({
      where: { id },
      with: { ...withOwners, former: { where: yield* still, orderBy: { id: "desc" } } },
    }),
  );
  return {
    ...recordOf(found, yield* servicesOf([id])),
    former: Array.map(former, Struct.pick(["id", "name", "size", "keptUntil"])),
  } satisfies DownloadDetails;
});

/** A file that is here, or one that it took the place of, to be sent to staff. */
export const sendingOwn = Effect.fn("Downloads.sendingOwn")(function* (id: DownloadId, former?: FormerFileId) {
  const { read } = yield* Database;
  const stored = { name: true, size: true, storedAs: true, storeId: true } as const;
  const {
    name,
    size: bytes,
    storedAs,
    storeId,
  } = yield* asked(
    former === undefined
      ? read.query.downloads.findFirst({ where: { id }, columns: stored })
      : read.query.formerFiles.findFirst({ where: { id: former, downloadId: id, ...(yield* still) }, columns: stored }),
  );
  // What is elsewhere is loaded from there.
  if (Predicate.isNull(name) || Predicate.isNull(bytes) || Predicate.isNull(storedAs)) return yield* new NotFound();
  return yield* sending({ name, size: bytes, storedAs, storeId });
});

/** Those of which it is time to look whether they can be downloaded. */
const due = Effect.map(Office, ({ now }) =>
  or(isNull(downloads.checkedAt), lt(downloads.checkedAt, DateTime.subtract(now, { hours: 12 }))),
);

/** How many files `checkAll` would look at. */
export const checkable = Effect.gen(function* () {
  const { read } = yield* Database;
  return yield* read.$count(downloads, yield* due);
});

/** Why a file cannot be downloaded, or nothing if it can. */
const problemOf = Effect.fnUntraced(function* ({
  storeId,
  storedAs,
  url,
}: Pick<Place, "storedAs" | "storeId" | "url">) {
  const silent: DownloadProblem = { _tag: "Silent" };
  if (Predicate.isNotNull(url)) {
    const { ask } = yield* Links;
    return yield* Effect.match(ask(url), {
      onFailure: () => silent,
      onSuccess: (status): DownloadProblem | null => (status < 300 ? null : { _tag: "Refused", status }),
    });
  }
  if (Predicate.isNull(storedAs)) return null;
  return yield* Effect.match(Stores.check({ storeId, storedAs }), {
    onFailure: ({ reason }): DownloadProblem => (reason === "Unreachable" ? silent : { _tag: "Missing" }),
    onSuccess: () => null,
  });
});

/** Looks whether each file can be downloaded, wherever it is, and answers at how many it has looked. */
export const checkAll = Effect.gen(function* () {
  const { transaction } = yield* Database;
  const found = yield* inquiry(
    Effect.gen(function* () {
      const { read } = yield* Database;
      return yield* read
        .select(Struct.pick(downloads, ["id", "storedAs", "storeId", "url"]))
        .from(downloads)
        .where(yield* due);
    }),
  );
  yield* Effect.forEach(
    found,
    ({ id, storedAs, storeId, url }) =>
      Effect.gen(function* () {
        const problem = yield* problemOf({ storedAs, storeId, url });
        const checkedAt = yield* DateTime.now;
        // Staff may have put it elsewhere in the meantime, of which nothing is known.
        const isSame = and(
          eq(downloads.id, id),
          sql`${downloads.url} is not distinct from ${url?.href ?? null}`,
          sql`${downloads.storedAs} is not distinct from ${storedAs}`,
        );
        yield* transaction(Writer.use((writer) => writer.update(downloads).set({ checkedAt, problem }).where(isSame)));
      }),
    { concurrency: 4, discard: true },
  );
  return found.length;
}).pipe(Effect.withSpan("Downloads.checkAll"));

/** How many files cannot be downloaded, or nothing if nobody has looked at any yet. */
export const broken = Effect.gen(function* () {
  const { read } = yield* Database;
  return (yield* read.$count(downloads, isNotNull(downloads.checkedAt))) === 0
    ? null
    : yield* read.$count(downloads, isNotNull(downloads.problem));
});

/** Which files somebody can have, wherever they stand. */
const isFor = Effect.fnUntraced(function* ({ customer }: Reader) {
  const owned = yield* ownersOf;
  return or(
    eq(downloads.access, "Everyone"),
    Predicate.isNull(customer) ? undefined : eq(downloads.access, "Customers"),
    customer?.seesServices === true
      ? and(eq(downloads.access, "Owners"), owned(eq(services.customerId, customer.id)))
      : undefined,
  );
});

type Shown = Pick<Row, "body" | "categoryId" | "id" | "name" | "position" | "size" | "title" | "updatedAt">;
const shown = Struct.pick(downloads, ["id", "categoryId", "title", "body", "position", "name", "size", "updatedAt"]);

const entryOf = (language: Reader["language"]) =>
  Effect.map(reading(language), (read) => (row: Shown): DownloadEntry => ({
    ...Struct.pick(row, ["id", "updatedAt"]),
    title: read(row.title),
    body: read(row.body),
    file: fileOf(row),
  }));

/** The files in some sections that a reader can have, with their places. */
export const listIn = Effect.fn("Downloads.listIn")(function* (reader: Reader, sections: ReadonlyArray<CategoryId>) {
  const { read } = yield* Database;
  const entry = yield* entryOf(reader.language);
  const found = yield* read
    .select(shown)
    .from(downloads)
    .where(and(inArray(downloads.categoryId, sections), yield* isFor(reader)));
  return Array.map(found, (row) => ({ ...Struct.pick(row, ["categoryId", "position"]), entry: entry(row) }));
});

const mostFound = 50;

/** Some files, as far as a reader can have them wherever they stand. */
export const some = Effect.fn("Downloads.some")(function* (reader: Reader, ids: ReadonlyArray<DownloadId>) {
  const sections = Array.map(yield* shownSections(reader), Struct.get("id"));
  const { read } = yield* Database;
  const found = yield* read
    .select(shown)
    .from(downloads)
    .where(and(inArray(downloads.id, ids), inArray(downloads.categoryId, sections), yield* isFor(reader)))
    .orderBy(downloads.position, downloads.id);
  return Array.map(found, yield* entryOf(reader.language));
});

/** The files that have what a reader looks for, the best ones first, with their places. */
export const search = Effect.fn("Downloads.search")(function* (
  reader: Reader,
  wanted: string,
  sections: ReadonlyArray<CategoryId>,
) {
  const { read } = yield* Database;
  const match = matching(downloads.searchable, wanted);
  if (Option.isNone(match)) return [];
  const { orderBy, where } = match.value;
  const found = yield* read
    .select(shown)
    .from(downloads)
    .where(and(inArray(downloads.categoryId, sections), yield* isFor(reader), where))
    .orderBy(...orderBy, downloads.id)
    .limit(mostFound);
  const entry = yield* entryOf(reader.language);
  return Array.map(found, (row) => ({ categoryId: row.categoryId, entry: entry(row) }));
});

/** The files that come with one service. Those that others can have as well stand in the help. */
export const ofService = Effect.fn("Downloads.ofService")(function* (id: ServiceId, reader: Reader) {
  const { read } = yield* Database;
  const owned = yield* ownersOf;
  const sections = Array.map(yield* shownSections(reader), Struct.get("id"));
  const { customer } = reader;
  if (Predicate.isNull(customer)) return [];
  const found = yield* read
    .select(shown)
    .from(downloads)
    .where(
      and(
        eq(downloads.access, "Owners"),
        inArray(downloads.categoryId, sections),
        owned(and(eq(services.id, id), eq(services.customerId, customer.id))),
      ),
    )
    .orderBy(downloads.position, downloads.id);
  return Array.map(found, yield* entryOf(reader.language));
});

/** For whom a file is at most. Who has what it belongs to is another question. */
export const readersOf: Readonly<Record<DownloadAccess["_tag"], Readers>> = {
  Everyone: "everyone",
  Customers: "customers",
  Owners: "customers",
  Nobody: "nobody",
};

/** Finds a file that a reader can have: where it is elsewhere, or what is here to be sent. */
export const find = Effect.fn("Downloads.find")(function* (id: DownloadId, reader: Reader) {
  const { read } = yield* Database;
  const found = yield* asked(first(read.select().from(downloads).where(eq(downloads.id, id))));
  yield* admitted({ categoryId: found.categoryId, readers: readersOf[found.access] }, reader);
  const [own] = yield* read
    .select({ id: downloads.id })
    .from(downloads)
    .where(and(eq(downloads.id, id), yield* isFor(reader)));
  if (own === undefined) return yield* new NotFound();
  const { name, size: bytes, storeId, storedAs, url } = found;
  return Predicate.isNotNull(url)
    ? ({ _tag: "Elsewhere", url } as const)
    : Predicate.isNotNull(name) && Predicate.isNotNull(bytes) && Predicate.isNotNull(storedAs)
      ? ({ _tag: "Here", file: yield* sending({ name, size: bytes, storedAs, storeId }) } as const)
      : yield* Effect.die(`The download ${id} is nowhere`);
});

/** Counts that a file was downloaded. Somebody who does so several times a day counts once. */
export const count = Effect.fn("Downloads.count")(function* (id: DownloadId) {
  const { ip } = columns(yield* Actor);
  if (!(yield* Limits.isFirst(["download", id, Limits.visitorOf(ip)], "1 day"))) return;
  yield* operation(
    Writer.use((writer) =>
      writer
        .update(downloads)
        .set({ downloads: sql`${downloads.downloads} + 1` })
        .where(eq(downloads.id, id)),
    ),
  );
});
