/** Files that customers can have. They stand in the sections of the help, and some are only for who has a product. */
import { and, eq, exists, inArray, or, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import type { DownloadAccess, DownloadEntry, DownloadFilter, DownloadInput, DownloadRecord } from "#domain/Downloads";
import { NotFound } from "#domain/Errors";
import type { CategoryId, DownloadId, ServiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { Translated } from "#domain/Translated";
import type { Readers } from "#domain/Vocabulary";

import { Actor, columns } from "./Actor.ts";
import { sending, type StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { matching, searchableOf } from "./database/Words.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { asked, audit, first, known, Office, officeWording, operation } from "./Operation.ts";
import { admitted, type Reader, reading, shownSections } from "./Readers.ts";

const { downloadAddons, downloadProducts, downloads, serviceAddons, services } = tables;

const log = Effect.fnUntraced(function* (
  change: Extract<Activity["_tag"], "RecordDeleted" | "RecordSaved">,
  name: Translated,
) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: change, record: "download", name: translate(name) });
});

const fileOf = ({ name, size: bytes }: Pick<typeof downloads.$inferSelect, "name" | "size">) =>
  Predicate.isNull(name) || Predicate.isNull(bytes) ? null : { name, size: bytes };

const withOwners = { products: { columns: { id: true } }, addons: { columns: { id: true } } } as const;

type Row = typeof downloads.$inferSelect;

const recordOf = ({
  access,
  addons,
  products,
  url,
  ...row
}: Omit<Row, "searchable" | "storedAs"> & {
  readonly products: ReadonlyArray<Pick<typeof tables.products.$inferSelect, "id">>;
  readonly addons: ReadonlyArray<Pick<typeof tables.addons.$inferSelect, "id">>;
}): DownloadRecord => ({
  ...Struct.pick(row, ["id", "categoryId", "title", "body", "position", "downloads", "updatedAt"]),
  access:
    access === "Owners"
      ? { _tag: access, products: Array.map(products, Struct.get("id")), addons: Array.map(addons, Struct.get("id")) }
      : { _tag: access },
  url: Predicate.isNull(url) ? null : new URL(url),
  file: fileOf(row),
});

/** What of a row comes from what staff enter. */
const rowOf = Effect.fnUntraced(function* (input: DownloadInput) {
  const { now } = yield* Office;
  return {
    ...Struct.pick(input, ["categoryId", "title", "body", "position"]),
    access: input.access._tag,
    searchable: searchableOf(input),
    updatedAt: now,
  };
});

const saveOwners = Effect.fnUntraced(function* (downloadId: DownloadId, access: DownloadAccess) {
  const writer = yield* Writer;
  yield* writer.delete(downloadProducts).where(eq(downloadProducts.downloadId, downloadId));
  yield* writer.delete(downloadAddons).where(eq(downloadAddons.downloadId, downloadId));
  const { addons, products } = access._tag === "Owners" ? access : { addons: [], products: [] };
  if (Array.isReadonlyArrayNonEmpty(products)) {
    yield* writer.insert(downloadProducts).values(Array.map(products, (productId) => ({ downloadId, productId })));
  }
  if (Array.isReadonlyArrayNonEmpty(addons)) {
    yield* writer.insert(downloadAddons).values(Array.map(addons, (addonId) => ({ downloadId, addonId })));
  }
});

type Place = Pick<Row, "name" | "size" | "storedAs" | "url">;

/** Where the file is after a change. Without a new one or an address it stays where it was, if it was here. */
const placeOf = ({ url }: DownloadInput, file: StoredFile | undefined): Option.Option<Place> =>
  file !== undefined
    ? Option.some({ ...file, url: null })
    : Predicate.isNotNull(url)
      ? Option.some({ name: null, size: null, storedAs: null, url: url.href })
      : Option.none();

export const add = Effect.fn("Downloads.add")(function* (input: DownloadInput, file?: StoredFile) {
  const writer = yield* Writer;
  const place = placeOf(input, file);
  if (Option.isNone(place)) return yield* refuse("download_empty");
  const { id } = yield* known(
    first(
      writer
        .insert(downloads)
        .values({ ...(yield* rowOf(input)), ...place.value })
        .returning({ id: downloads.id }),
    ),
  );
  yield* saveOwners(id, input.access);
  yield* log("RecordSaved", input.title);
  return id;
});

export const edit = Effect.fn("Downloads.edit")(function* (id: DownloadId, input: DownloadInput, file?: StoredFile) {
  const writer = yield* Writer;
  const { storedAs } = yield* asked(
    first(writer.select({ storedAs: downloads.storedAs }).from(downloads).where(eq(downloads.id, id)).for("update")),
  );
  const place = placeOf(input, file);
  if (Option.isNone(place) && Predicate.isNull(storedAs)) return yield* refuse("download_empty");
  yield* writer
    .update(downloads)
    .set({ ...(yield* rowOf(input)), ...Option.getOrUndefined(place) })
    .where(eq(downloads.id, id));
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

/** The files for staff, the newest first. */
export const records = Effect.fn("Downloads.records")(function* ({ before, ...where }: DownloadFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.downloads.findMany({
    where: { ...where, ...(before === undefined ? {} : { id: { lt: before } }) },
    orderBy: { id: "desc" },
    limit: size + 1,
    with: withOwners,
  });
  const { entries, isLast } = pageOf(found);
  return { entries: Array.map(entries, recordOf), isLast };
});

export const record = Effect.fn("Downloads.record")(function* (id: DownloadId) {
  const { read } = yield* Database;
  return recordOf(yield* asked(read.query.downloads.findFirst({ where: { id }, with: withOwners })));
});

/** The active services of which a file is. */
const ownersOf = Effect.map(Database, ({ read }) => (which: SQL | undefined) => {
  const ofProduct = exists(
    read
      .select({ id: downloadProducts.productId })
      .from(downloadProducts)
      .where(and(eq(downloadProducts.downloadId, downloads.id), eq(downloadProducts.productId, services.productId))),
  );
  const ofAddon = exists(
    read
      .select({ id: downloadAddons.addonId })
      .from(downloadAddons)
      .innerJoin(serviceAddons, eq(serviceAddons.addonId, downloadAddons.addonId))
      .where(
        and(
          eq(downloadAddons.downloadId, downloads.id),
          eq(serviceAddons.serviceId, services.id),
          eq(serviceAddons.status, "active"),
        ),
      ),
  );
  return exists(
    read
      .select({ id: services.id })
      .from(services)
      .where(and(which, eq(services.status, "active"), or(ofProduct, ofAddon))),
  );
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

/** The files that have what a reader looks for, the best ones first. */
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
  return Array.map(found, yield* entryOf(reader.language));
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
const readersOf: Readonly<Record<DownloadAccess["_tag"], Readers>> = {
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
  const { name, size: bytes, storedAs, url } = found;
  return Predicate.isNotNull(url)
    ? ({ _tag: "Elsewhere", url } as const)
    : Predicate.isNotNull(name) && Predicate.isNotNull(bytes) && Predicate.isNotNull(storedAs)
      ? ({ _tag: "Here", file: yield* sending({ name, size: bytes, storedAs }) } as const)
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
