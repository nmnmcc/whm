/** The news of the operator: what staff write, and what of it readers see where. */
import { and, count, eq, exists, gt, inArray, isNotNull, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Record, Struct } from "effect";

import type { Activity, RecordKind } from "#domain/Activity";
import { type Month, ofInstant } from "#domain/CalendarDate";
import {
  type AnnouncementFigures,
  type AnnouncementFilter,
  type AnnouncementInput,
  type AnnouncementRecord,
  NewsReaders,
  NewsSubject,
  type NewsSubjectView,
  type Publication,
  type StaffAnnouncementEntry,
  type StaffAnnouncementFilter,
} from "#domain/Content";
import { NotFound } from "#domain/Errors";
import type { AnnouncementId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { pageOf, size } from "#domain/Page";
import type { Permission } from "#domain/Permission";
import type { PriceChange } from "#domain/PriceChanges";
import type { Translated } from "#domain/Translated";
import type { NewsPlace } from "#domain/Vocabulary";

import { actingAdmin, Actor, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { matching, searchableOf } from "./database/Words.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { asked, audit, first, known, Office, officeWording, operation } from "./Operation.ts";
import { admission, audiences, publicationOf, type Reader, reading } from "./Readers.ts";
import { permitted } from "./Staff.ts";

const { admins, announcements, networkIssues, priceChanges, products } = tables;

type Row = typeof announcements.$inferSelect;

/** Writes into the log what was done to a piece of news, by its title in the operator's own language. */
const log = Effect.fnUntraced(function* (
  change: Extract<Activity, { readonly record: RecordKind }>["_tag"],
  title: Translated,
) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: change, record: "announcement", name: translate(title) });
});

const none = { productId: null, priceChangeId: null, networkIssueId: null };

/** The columns that say what news tells of. */
const pointing = NewsSubject.match({
  Product: ({ id }) => ({ ...none, productId: id }),
  PriceChange: ({ id }) => ({ ...none, priceChangeId: id }),
  NetworkIssue: ({ id }) => ({ ...none, networkIssueId: id }),
});

const subjectOf = ({
  networkIssueId,
  priceChangeId,
  productId,
}: Pick<Row, "networkIssueId" | "priceChangeId" | "productId">): NewsSubject | null =>
  productId !== null
    ? { _tag: "Product", id: productId }
    : priceChangeId !== null
      ? { _tag: "PriceChange", id: priceChangeId }
      : networkIssueId !== null
        ? { _tag: "NetworkIssue", id: networkIssueId }
        : null;

/** What staff need to know that there is something of which news tells. */
const needed = { Product: "catalog", PriceChange: "services", NetworkIssue: "content" } as const satisfies Record<
  NewsSubject["_tag"],
  Permission
>;

const about = {
  product: { columns: { name: true, status: true } },
  priceChange: { columns: { change: true, day: true, listedAt: true, noticedAt: true } },
  networkIssue: { columns: { title: true, startsAt: true, status: true } },
} as const;

type Found = Row & {
  readonly product: Pick<typeof products.$inferSelect, "name" | "status"> | null;
  readonly priceChange: Pick<typeof priceChanges.$inferSelect, "change" | "day" | "listedAt" | "noticedAt"> | null;
  readonly networkIssue: Pick<typeof networkIssues.$inferSelect, "startsAt" | "status" | "title"> | null;
};

/** The names of the products whose prices change. */
const repriced = Effect.fnUntraced(function* (changes: ReadonlyArray<Found["priceChange"]>) {
  const { read } = yield* Database;
  const ids = Array.flatMap(changes, (found) => (found?.change._tag === "Product" ? [found.change.productId] : []));
  return Array.isReadonlyArrayEmpty(ids)
    ? []
    : yield* read.query.products.findMany({ columns: { id: true, name: true }, where: { id: { in: ids } } });
});

/** What some news is about. Whoever may not see it learns only that there is something. */
const aboutThem = Effect.fnUntraced(function* (
  rows: ReadonlyArray<Pick<Found, "networkIssue" | "priceChange" | "product"> & { readonly of: NewsSubject }>,
) {
  const may = yield* permitted;
  const { settings } = yield* Office;
  const names = yield* repriced(Array.map(rows, Struct.get("priceChange")));
  const nameOf = (change: PriceChange) =>
    Option.getOrNull(
      Option.map(
        Array.findFirst(names, ({ id }) => change._tag === "Product" && change.productId === id),
        Struct.get("name"),
      ),
    );
  return Array.map(rows, ({ networkIssue, of, priceChange, product }): NewsSubjectView => {
    const [name, day, isOut] =
      product !== null
        ? [product.name, null, product.status !== "draft"]
        : priceChange !== null
          ? [
              nameOf(priceChange.change),
              priceChange.day,
              priceChange.listedAt !== null || priceChange.noticedAt !== null,
            ]
          : networkIssue !== null
            ? [
                networkIssue.title,
                ofInstant(DateTime.setZone(networkIssue.startsAt, settings.timeZone)),
                networkIssue.status !== null,
              ]
            : [null, null, true];
    return may(needed[of._tag]) ? { of, name, day, isOut } : { of, name: null, day: null, isOut };
  });
});

const withSubject = ({ networkIssue, priceChange, product, ...row }: Found) => {
  const of = subjectOf(row);
  return of === null ? [] : [{ networkIssue, priceChange, product, of }];
};

const isSame = (one: NewsSubject, other: NewsSubject) => one._tag === other._tag && one.id === other.id;

/** The latest of each kind are offered to whoever writes news. */
const mostOffered = 20;

/** What news can tell of, the latest first. */
export const subjects = Effect.gen(function* () {
  const { read } = yield* Database;
  const may = yield* permitted;
  const latest = { orderBy: { id: "desc" }, limit: mostOffered } as const;
  const sold = may(needed.Product)
    ? yield* read.query.products.findMany({
        columns: { id: true, ...about.product.columns },
        where: { status: { ne: "retired" } },
        orderBy: { position: "asc", id: "asc" },
      })
    : [];
  const changes = may(needed.PriceChange)
    ? yield* read.query.priceChanges.findMany({
        ...latest,
        columns: { id: true, ...about.priceChange.columns },
        where: { withdrawnAt: { isNull: true } },
      })
    : [];
  const issues = may(needed.NetworkIssue)
    ? yield* read.query.networkIssues.findMany({ ...latest, columns: { id: true, ...about.networkIssue.columns } })
    : [];
  const nothing = { product: null, priceChange: null, networkIssue: null };
  return yield* aboutThem([
    ...Array.map(sold, (product) => ({ ...nothing, product, of: { _tag: "Product" as const, id: product.id } })),
    ...Array.map(changes, (priceChange) => ({
      ...nothing,
      priceChange,
      of: { _tag: "PriceChange" as const, id: priceChange.id },
    })),
    ...Array.map(issues, (networkIssue) => ({
      ...nothing,
      networkIssue,
      of: { _tag: "NetworkIssue" as const, id: networkIssue.id },
    })),
  ]);
}).pipe(Effect.withSpan("Announcements.subjects"));

const detailed = { admin: { columns: { name: true } }, ...about } as const;

const recordOf = (
  { admin, isAwaiting, ...row }: Found & { readonly admin: Pick<typeof admins.$inferSelect, "name"> | null },
  state: Publication,
  told: ReadonlyArray<NewsSubjectView>,
): AnnouncementRecord => {
  const of = subjectOf(row);
  return {
    ...Struct.pick(row, ["id", "title", "body", "publishedAt", "readers", "places", "views"]),
    state,
    author: admin?.name ?? null,
    subject: of === null ? null : { of, isAwaited: isAwaiting },
    about: of === null ? null : Option.getOrNull(Array.findFirst(told, (one) => isSame(one.of, of))),
  };
};

export const view = Effect.fn("Announcements.view")(function* (id: AnnouncementId) {
  const { read } = yield* Database;
  const found = yield* asked(read.query.announcements.findFirst({ where: { id }, with: detailed }));
  return recordOf(found, (yield* publicationOf)(found), yield* aboutThem(withSubject(found)));
});

/** The columns of a piece of news. */
const written = ({ subject, ...input }: AnnouncementInput) => ({
  ...input,
  searchable: searchableOf(input),
  ...(subject === null ? none : pointing(subject.of)),
  isAwaiting: subject?.isAwaited ?? false,
});

/** Refuses news that waits for what readers know of already, as nothing would publish it. */
const awaiting = Effect.fnUntraced(function* (id: AnnouncementId) {
  const { about: found, state, subject } = yield* known(view(id));
  const isLate = state !== "published" && subject?.isAwaited === true && found?.isOut === true;
  yield* isLate ? refuse("news_subject_out") : Effect.void;
});

export const add = Effect.fn("Announcements.add")(function* (input: AnnouncementInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(announcements)
        .values({ ...written(input), adminId: yield* actingAdmin })
        .returning({ id: announcements.id }),
    ),
  );
  yield* awaiting(id);
  yield* log("RecordSaved", input.title);
  return id;
});

/** Changes a piece of news. Readers see it at once if it is published. */
export const edit = Effect.fn("Announcements.edit")(function* (id: AnnouncementId, input: AnnouncementInput) {
  const writer = yield* Writer;
  const { now: updatedAt } = yield* Office;
  yield* asked(
    first(
      writer
        .update(announcements)
        .set({ ...written(input), updatedAt })
        .where(eq(announcements.id, id))
        .returning({ id: announcements.id }),
    ),
  );
  yield* awaiting(id);
  yield* log("RecordSaved", input.title);
});

/** Sets from when on readers see some news, and that it waits for nothing any more. */
const date = Effect.fnUntraced(function* (which: SQL | undefined, publishedAt: DateTime.Utc | null) {
  const writer = yield* Writer;
  const dated = yield* writer
    .update(announcements)
    .set({ publishedAt, isAwaiting: false })
    .where(which)
    .returning({ title: announcements.title });
  yield* Effect.forEach(dated, ({ title }) => log("RecordSaved", title), { discard: true });
});

/** The news of which it is not time yet. */
const isAhead = (now: DateTime.Utc) => or(isNull(announcements.publishedAt), gt(announcements.publishedAt, now));

/** Publishes news now, unless readers see it already. */
export const publish = Effect.fn("Announcements.publish")(function* (id: AnnouncementId) {
  const { now } = yield* Office;
  yield* view(id);
  yield* date(and(eq(announcements.id, id), isAhead(now)), now);
});

/** Makes a draft of news again. */
export const withdraw = Effect.fn("Announcements.withdraw")(function* (id: AnnouncementId) {
  yield* view(id);
  yield* date(eq(announcements.id, id), null);
});

/** Publishes the news that waits for something that readers know of from now on. */
export const release = Effect.fn("Announcements.release")(function* (subject: NewsSubject) {
  const { now } = yield* Office;
  const column = NewsSubject.match(subject, {
    Product: ({ id }) => eq(announcements.productId, id),
    PriceChange: ({ id }) => eq(announcements.priceChangeId, id),
    NetworkIssue: ({ id }) => eq(announcements.networkIssueId, id),
  });
  yield* date(and(column, eq(announcements.isAwaiting, true), isAhead(now)), now);
});

export const remove = Effect.fn("Announcements.remove")(function* (id: AnnouncementId) {
  const writer = yield* Writer;
  const { title } = yield* asked(
    first(writer.delete(announcements).where(eq(announcements.id, id)).returning({ title: announcements.title })),
  );
  yield* log("RecordDeleted", title);
});

/** The month in which something was published or will be, on the clocks of the operator. */
const monthOf = Effect.map(
  Office,
  ({ settings }) =>
    ({ publishedAt }: Pick<typeof announcements, "publishedAt">) =>
      sql<Month>`to_char(${publishedAt} at time zone ${DateTime.zoneToString(settings.timeZone)}, 'YYYY-MM')`,
);

/** Drafts come first, and then what is published last. */
const latestFirst = { publishedAt: "desc", id: "desc" } as const;

/** What comes after some news in that order. */
const after = (before: AnnouncementId | undefined) =>
  before === undefined
    ? {}
    : {
        RAW: ({ id, publishedAt }: Pick<typeof announcements, "id" | "publishedAt">) =>
          sql`(coalesce(${publishedAt}, 'infinity'), ${id}) < (select coalesce(${announcements.publishedAt}, 'infinity'), ${announcements.id} from ${announcements} where ${announcements.id} = ${before})`,
      };

const inMonth = (month: Month | undefined) =>
  Effect.map(monthOf, (monthIn) =>
    month === undefined
      ? {}
      : { RAW: (table: Pick<typeof announcements, "publishedAt">) => sql`${monthIn(table)} = ${month}` },
  );

/** The news for staff. */
export const list = Effect.fn("Announcements.list")(function* ({
  before,
  language,
  month,
  search = "",
  state,
  writer,
}: StaffAnnouncementFilter) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.announcements.findMany({
    where: {
      AND: [
        after(before),
        yield* inMonth(month),
        writer === undefined ? {} : { adminId: writer },
        state === undefined
          ? {}
          : {
              publishedAt: { draft: { isNull: true as const }, planned: { gt: now }, published: { lte: now } }[state],
            },
        language === undefined
          ? {}
          : { RAW: ({ title }: Pick<typeof announcements, "title">) => sql`${title} ? ${language}` },
        {
          RAW: ({ searchable }: Pick<typeof announcements, "searchable">) =>
            Option.getOrElse(
              Option.map(matching(searchable, search), ({ where }) => where),
              () => sql`true`,
            ),
        },
      ],
    },
    with: detailed,
    orderBy: latestFirst,
    limit: size + 1,
  });
  const page = pageOf(found);
  const stateOf = yield* publicationOf;
  const subjectViews = yield* aboutThem(Array.flatMap(page.entries, withSubject));
  return {
    ...page,
    entries: Array.map(page.entries, (row): StaffAnnouncementEntry =>
      Struct.omit(recordOf(row, stateOf(row), subjectViews), ["body", "places", "subject"]),
    ),
  };
});

/** How many announcements there are in each state and month, and who has written them. */
export const figures = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const month = (yield* monthOf)(announcements);
  const states = {
    draft: isNull(announcements.publishedAt),
    planned: gt(announcements.publishedAt, now),
    published: lte(announcements.publishedAt, now),
  };
  return {
    all: yield* read.$count(announcements),
    states: yield* Effect.all(Record.map(states, (state) => read.$count(announcements, state))),
    // The time zone is a parameter, which would not be the same one in each place. So the first column is named by its place.
    months: yield* read
      .select({ month, announcements: count() })
      .from(announcements)
      .where(isNotNull(announcements.publishedAt))
      .groupBy(sql`1`)
      .orderBy(sql`1 desc`),
    writers: yield* read
      .select({ id: admins.id, name: admins.name })
      .from(admins)
      .where(
        exists(
          read
            .select({ one: sql`1` })
            .from(announcements)
            .where(eq(announcements.adminId, admins.id)),
        ),
      )
      .orderBy(admins.name),
  } satisfies AnnouncementFigures;
}).pipe(Effect.withSpan("Announcements.figures"));

/** Of those for whom news can be, the ones to whom a reader belongs. */
const among = (reader: Reader) => Array.intersection(NewsReaders.literals, audiences(reader));

/** What a reader can see by now, wherever it is shown. */
const shownTo = (reader: Reader) =>
  Effect.map(Office, ({ now }) => ({
    publishedAt: { lte: now },
    readers: { in: among(reader) },
  }));

const shownIn = (place: NewsPlace) => ({
  RAW: ({ places }: Pick<typeof announcements, "places">) => sql`${places} ? ${place}`,
});

/** What is published has a time, which the query has asked for already. */
const dated = <A extends Pick<Row, "publishedAt">>(rows: ReadonlyArray<A>) =>
  Array.flatMap(rows, ({ publishedAt, ...row }) => (publishedAt === null ? [] : [{ ...row, publishedAt }]));

const seen = Effect.fnUntraced(function* (language: Language) {
  const read = yield* reading(language);
  return ({
    body,
    id,
    publishedAt,
    title,
    updatedAt,
  }: Pick<Row, "body" | "id" | "title" | "updatedAt"> & { readonly publishedAt: DateTime.Utc }) => ({
    id,
    publishedAt,
    updatedAt,
    title: read(title),
    body: read(body),
  });
});

/** The news that a reader sees in a place, the latest first. */
export const shown = Effect.fn("Announcements.shown")(function* (
  reader: Reader,
  { before, month, place = "page" }: AnnouncementFilter & { readonly place?: NewsPlace } = {},
) {
  const { read } = yield* Database;
  const found = yield* read.query.announcements.findMany({
    where: { AND: [yield* shownTo(reader), shownIn(place), after(before), yield* inMonth(month)] },
    orderBy: latestFirst,
    limit: size + 1,
  });
  return pageOf(Array.map(dated(found), yield* seen(reader.language)));
});

/** The months with news that a reader sees, the latest first. */
export const months = Effect.fn("Announcements.months")(function* (reader: Reader) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const month = (yield* monthOf)(announcements);
  return yield* read
    .select({ month, announcements: count() })
    .from(announcements)
    .where(
      and(
        lte(announcements.publishedAt, now),
        inArray(announcements.readers, among(reader)),
        sql`${announcements.places} ? 'page'`,
      ),
    )
    .groupBy(sql`1`)
    .orderBy(sql`1 desc`);
});

/** Some news that a reader can see. Signing in helps those who would see it then. */
const readable = Effect.fnUntraced(function* (id: AnnouncementId, reader: Reader) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* asked(
    read.query.announcements.findFirst({
      where: { id, publishedAt: { lte: now } },
      with: { admin: { columns: { name: true } } },
    }),
  );
  yield* Effect.fromResult(admission(found.readers, reader));
  return found;
});

/** So many others are named beside some news, and so many of them can be newer. */
const around = { all: 4, newer: 2 };

/** A piece of news as its page has it. */
export const page = Effect.fn("Announcements.page")(function* (id: AnnouncementId, reader: Reader) {
  const { read } = yield* Database;
  const { admin, ...found } = yield* readable(id, reader);
  const listed = [yield* shownTo(reader), shownIn("page")];
  const older = yield* read.query.announcements.findMany({
    where: { AND: [...listed, after(id)] },
    orderBy: latestFirst,
    limit: around.all,
  });
  const newer = yield* read.query.announcements.findMany({
    where: { AND: [...listed, { id: { ne: id }, NOT: after(id) }] },
    orderBy: { publishedAt: "asc", id: "asc" },
    limit: around.newer,
  });
  const see = yield* seen(reader.language);
  const [own] = dated([found]);
  if (own === undefined) return yield* new NotFound();
  return {
    ...see(own),
    author: admin?.name ?? null,
    others: Array.map(dated(Array.take([...Array.reverse(newer), ...older], around.all)), (other) =>
      Struct.pick(see(other), ["id", "title", "publishedAt"]),
    ),
  };
});

/** Notes that some news was read. A visitor counts once a day, however often they read it. */
export const countView = Effect.fn("Announcements.countView")(function* (id: AnnouncementId, reader: Reader) {
  const { ip } = columns(yield* Actor);
  if (!(yield* Limits.isFirst(["view", id, Limits.visitorOf(ip)], "1 day"))) return;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* readable(id, reader);
      yield* writer
        .update(announcements)
        .set({ views: sql`${announcements.views} + 1` })
        .where(eq(announcements.id, id));
    }),
  );
});

/** All news that visitors can read by itself, for whoever makes a map of the pages. */
export const listed = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const visitor: Reader = { language: settings.language, customer: null };
  return dated(
    yield* read.query.announcements.findMany({
      columns: { id: true, publishedAt: true },
      where: { AND: [yield* shownTo(visitor), shownIn("page")] },
      orderBy: { id: "asc" },
    }),
  );
});
