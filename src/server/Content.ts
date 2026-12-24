/**
 * What the operator publishes: announcements and the knowledge base. Staff
 * edit the texts in every language; a reader gets each in their own, or else
 * in another one that there is.
 */
import { and, asc, count, desc, eq, gt, inArray, lte, ne, sql } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, Order, pipe, String, Struct } from "effect";

import type { Activity, RecordKind } from "#domain/Activity";
import { addDays } from "#domain/CalendarDate";
import type {
  AnnouncementFilter,
  AnnouncementInput,
  ArticleCounts,
  ArticleEntry,
  ArticleFilter,
  ArticleInput,
  CategoryInput,
  Findings,
  Section,
} from "#domain/Content";
import { downloadAt } from "#domain/Downloads";
import type { AnnouncementId, ArticleId, CategoryId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { linksOf } from "#domain/Markdown";
import { pageOf, size } from "#domain/Page";
import { find, type Translated } from "#domain/Translated";

import { actingAdmin, Actor, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { isAfter } from "./database/Paging.ts";
import * as tables from "./database/schema/index.ts";
import { matching, searchableOf, wordsOf } from "./database/Words.ts";
import * as Downloads from "./Downloads.ts";
import * as Limits from "./Limits.ts";
import { asked, audit, first, known, Office, officeWording, operation } from "./Operation.ts";
import { admitted, audiences, type PlacedSection, type Reader, reading, shownSections } from "./Readers.ts";
import { wordingFor } from "./Wording.ts";

const { announcements, articles, categories, missedSearches } = tables;

type Change = Extract<Activity, { readonly record: RecordKind }>["_tag"];

/** Writes into the log what was done to a text, by its name in the operator's own language. */
const log = Effect.fnUntraced(function* (change: Change, record: RecordKind, name: Translated) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: change, record, name: translate(name) });
});

const newest = { limit: size + 1 } as const;

export const addAnnouncement = Effect.fn("Content.addAnnouncement")(function* (input: AnnouncementInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(announcements)
        .values({ ...input, adminId: yield* actingAdmin })
        .returning({ id: announcements.id }),
    ),
  );
  yield* log("RecordSaved", "announcement", input.title);
  return id;
});

export const editAnnouncement = Effect.fn("Content.editAnnouncement")(function* (
  id: AnnouncementId,
  input: AnnouncementInput,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* asked(
    first(
      writer
        .update(announcements)
        .set({ ...input, updatedAt: now })
        .where(eq(announcements.id, id))
        .returning({ id: announcements.id }),
    ),
  );
  yield* log("RecordSaved", "announcement", input.title);
});

export const removeAnnouncement = Effect.fn("Content.removeAnnouncement")(function* (id: AnnouncementId) {
  const writer = yield* Writer;
  const { title } = yield* asked(
    first(writer.delete(announcements).where(eq(announcements.id, id)).returning({ title: announcements.title })),
  );
  yield* log("RecordDeleted", "announcement", title);
});

const announcementsAfter = (before: AnnouncementId | undefined) =>
  before === undefined
    ? {}
    : {
        RAW: ({ id, publishedAt }: Pick<typeof announcements, "id" | "publishedAt">) =>
          isAfter(
            { id, at: publishedAt },
            { table: announcements, id: announcements.id, at: announcements.publishedAt },
            before,
          ),
      };

const latestAnnouncements = { ...newest, orderBy: { publishedAt: "desc", id: "desc" } } as const;

/** All announcements for staff, the latest first. */
export const announcementRecords = Effect.fn("Content.announcementRecords")(function* (before?: AnnouncementId) {
  const { read } = yield* Database;
  return pageOf(
    yield* read.query.announcements.findMany({ ...latestAnnouncements, where: announcementsAfter(before) }),
  );
});

/** What was announced until now. */
const announced = Effect.map(Office, ({ now }) => ({ published: true, publishedAt: { lte: now } }));

const announcementView = Effect.fnUntraced(function* (language: Language) {
  const read = yield* reading(language);
  return ({ body, id, publishedAt, title, updatedAt }: typeof announcements.$inferSelect) => ({
    id,
    publishedAt,
    updatedAt,
    title: read(title),
    body: read(body),
  });
});

/** The month in which something was announced, on the clocks of the operator. */
const monthOf = Effect.map(
  Office,
  ({ settings }) =>
    ({ publishedAt }: Pick<typeof announcements, "publishedAt">) =>
      sql<string>`to_char(${publishedAt} at time zone ${DateTime.zoneToString(settings.timeZone)}, 'YYYY-MM')`,
);

/** The announcements that everybody can read, the latest first. */
export const announcementList = Effect.fn("Content.announcementList")(function* (
  language: Language,
  { before, month }: AnnouncementFilter = {},
) {
  const { read } = yield* Database;
  const inMonth = yield* monthOf;
  const found = yield* read.query.announcements.findMany({
    ...latestAnnouncements,
    where: {
      AND: [
        yield* announced,
        announcementsAfter(before),
        ...(month === undefined
          ? []
          : [{ RAW: (table: Pick<typeof announcements, "publishedAt">) => sql`${inMonth(table)} = ${month}` }]),
      ],
    },
  });
  return pageOf(Array.map(found, yield* announcementView(language)));
});

/** The months with announcements that everybody can read, the latest first. */
export const announcementMonths = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const month = (yield* monthOf)(announcements);
  // The time zone is a parameter, which would not be the same one in each place.
  // So the first column is named by its place.
  return yield* read
    .select({ month, announcements: count() })
    .from(announcements)
    .where(and(eq(announcements.published, true), lte(announcements.publishedAt, now)))
    .groupBy(sql`1`)
    .orderBy(sql`1 desc`);
}).pipe(Effect.withSpan("Content.announcementMonths"));

/** So many others are named beside an announcement, and so many of them can be newer. */
const around = { all: 4, newer: 2 };

/** An announcement as its page has it. */
export const announcement = Effect.fn("Content.announcement")(function* (id: AnnouncementId, language: Language) {
  const { read } = yield* Database;
  const isAnnounced = yield* announced;
  const { admin, ...found } = yield* asked(
    read.query.announcements.findFirst({
      where: { id, ...isAnnounced },
      with: { admin: { columns: { name: true } } },
    }),
  );
  const older = yield* read.query.announcements.findMany({
    ...latestAnnouncements,
    where: { AND: [isAnnounced, announcementsAfter(id)] },
    limit: around.all,
  });
  const newer = yield* read.query.announcements.findMany({
    where: { AND: [isAnnounced, { id: { ne: id }, NOT: announcementsAfter(id) }] },
    orderBy: { publishedAt: "asc", id: "asc" },
    limit: around.newer,
  });
  const view = yield* announcementView(language);
  return {
    ...view(found),
    author: admin?.name ?? null,
    others: Array.map(Array.take([...Array.reverse(newer), ...older], around.all), (other) =>
      Struct.pick(view(other), ["id", "title", "publishedAt"]),
    ),
  };
});

export const addCategory = Effect.fn("Content.addCategory")(function* (input: CategoryInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(categories).values(input).returning({ id: categories.id })));
  yield* log("RecordSaved", "category", input.name);
  return id;
});

export const editCategory = Effect.fn("Content.editCategory")(function* (id: CategoryId, input: CategoryInput) {
  const writer = yield* Writer;
  yield* asked(
    first(writer.update(categories).set(input).where(eq(categories.id, id)).returning({ id: categories.id })),
  );
  yield* log("RecordSaved", "category", input.name);
});

/** Removes a section with all that is in it. */
export const removeCategory = Effect.fn("Content.removeCategory")(function* (id: CategoryId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(categories).where(eq(categories.id, id)).returning({ name: categories.name })),
  );
  yield* log("RecordDeleted", "category", name);
});

export const addArticle = Effect.fn("Content.addArticle")(function* (input: ArticleInput) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { id } = yield* known(
    first(
      writer
        .insert(articles)
        .values({ ...input, searchable: searchableOf(input), updatedAt: now })
        .returning({ id: articles.id }),
    ),
  );
  yield* log("RecordSaved", "article", input.title);
  return id;
});

export const editArticle = Effect.fn("Content.editArticle")(function* (id: ArticleId, input: ArticleInput) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* asked(
    first(
      writer
        .update(articles)
        .set({ ...input, searchable: searchableOf(input), updatedAt: now })
        .where(eq(articles.id, id))
        .returning({ id: articles.id }),
    ),
  );
  yield* log("RecordSaved", "article", input.title);
});

export const removeArticle = Effect.fn("Content.removeArticle")(function* (id: ArticleId) {
  const writer = yield* Writer;
  const { title } = yield* asked(
    first(writer.delete(articles).where(eq(articles.id, id)).returning({ title: articles.title })),
  );
  yield* log("RecordDeleted", "article", title);
});

/** The articles for staff, the newest first. */
export const articleRecords = Effect.fn("Content.articleRecords")(function* ({ before, ...where }: ArticleFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.articles.findMany({
    ...newest,
    where: { ...where, ...(before === undefined ? {} : { id: { lt: before } }) },
    orderBy: { id: "desc" },
    columns: { body: false, searchable: false, searchTexts: false },
  });
  return pageOf(found);
});

/** An article with its texts in every language, for staff. */
export const articleRecord = Effect.fn("Content.articleRecord")(function* (id: ArticleId) {
  const { read } = yield* Database;
  return yield* asked(read.query.articles.findFirst({ where: { id }, columns: { searchable: false } }));
});

interface Placed {
  readonly position: number;
  readonly name: string;
}

/** By place, and then by name in the order of the language. */
const inOrder = Effect.fnUntraced(function* (language: Language) {
  const { settings } = yield* Office;
  const { format } = wordingFor({ language, region: null, timeZone: null }, settings);
  return Order.combine(
    Order.mapInput(Order.Number, ({ position }: Placed) => position),
    Order.mapInput(format.order, ({ name }: Placed) => name),
  );
});

/** What a reader sees in each section: sections within sections, and the articles and files in them. */
const shelves = Effect.fnUntraced(function* (reader: Reader) {
  const { read } = yield* Database;
  const inLanguage = yield* reading(reader.language);
  const order = yield* inOrder(reader.language);
  const shown = yield* shownSections(reader);
  const found = yield* read.query.articles.findMany({
    where: { readers: { in: [...audiences(reader)] } },
    columns: { id: true, categoryId: true, position: true, title: true, updatedAt: true, views: true },
  });
  const files = yield* Downloads.listIn(reader, Array.map(shown, Struct.get("id")));
  const articlesIn = (id: CategoryId): ReadonlyArray<ArticleEntry> =>
    pipe(
      Array.filter(found, ({ categoryId }) => categoryId === id),
      Array.map(({ title, ...article }) => ({ ...article, title: inLanguage(title) })),
      Array.sortWith(({ position, title }) => ({ position, name: title.text }), order),
      Array.map(Struct.pick(["id", "title", "updatedAt", "views"])),
    );
  const filesIn = (id: CategoryId) =>
    pipe(
      Array.filter(files, ({ categoryId }) => categoryId === id),
      Array.sortWith(({ entry, position }) => ({ position, name: entry.title.text }), order),
      Array.map(Struct.get("entry")),
    );
  const sectionsIn = (parent: CategoryId | null): ReadonlyArray<Section> =>
    pipe(
      Array.filter(shown, ({ parentId }) => parentId === parent),
      Array.map(({ id, name, position }) => ({ id, position, name: inLanguage(name) })),
      Array.sortWith(({ name, position }) => ({ position, name: name.text }), order),
      Array.map(({ id, name }) => ({
        id,
        name,
        articles: articlesIn(id),
        downloads: filesIn(id),
        sections: sectionsIn(id),
      })),
    );
  return sectionsIn;
});

/** The whole knowledge base as a reader sees it. */
export const knowledgeBase = Effect.fn("Content.knowledgeBase")(function* (reader: Reader) {
  const sectionsIn = yield* shelves(reader);
  return sectionsIn(null);
});

/** One section of it, with all that is in it. */
export const section = Effect.fn("Content.section")(function* (id: CategoryId, reader: Reader) {
  const { parentId, path } = yield* admitted({ categoryId: id, readers: "everyone" }, reader);
  const sectionsIn = yield* shelves(reader);
  const inLanguage = yield* reading(reader.language);
  const own = Array.findFirst(sectionsIn(parentId), (each) => each.id === id);
  return {
    section: yield* Effect.orDie(Effect.fromOption(own)),
    path: Array.map(Array.dropRight(path, 1), (category) => ({ id: category.id, name: inLanguage(category.name) })),
  };
});

const mostFound = 50;

const listed = Struct.pick(articles, ["id", "title", "updatedAt", "views"]);

const entryOf = (language: Language) =>
  Effect.map(
    reading(language),
    (read) =>
      ({
        title,
        ...article
      }: Pick<typeof articles.$inferSelect, "id" | "title" | "updatedAt" | "views">): ArticleEntry => ({
        ...article,
        title: read(title),
      }),
  );

/** Whether an article is in one of these sections and for a reader. */
const isFor = (reader: Reader, sections: ReadonlyArray<CategoryId>) =>
  and(inArray(articles.readers, audiences(reader)), inArray(articles.categoryId, [...sections]));

/** Names for each of these sections the outermost that it is in, in the language of a reader. */
const outermostOf = Effect.fnUntraced(function* (shown: ReadonlyArray<PlacedSection>, language: Language) {
  const inLanguage = yield* reading(language);
  const names = HashMap.fromIterable(Array.map(shown, ({ id, path }) => [id, inLanguage(path[0].name)] as const));
  return <A>(categoryId: CategoryId, entry: A) =>
    Option.map(HashMap.get(names, categoryId), (category) => ({ ...entry, category }));
});

/** What has the words that a reader looks for, in any language, the best first. */
export const search = Effect.fn("Content.search")(function* (wanted: string, reader: Reader) {
  const { read } = yield* Database;
  const match = matching(articles.searchable, wanted);
  if (Option.isNone(match)) return { articles: [], downloads: [] };
  const shown = yield* shownSections(reader);
  const sections = Array.map(shown, Struct.get("id"));
  const placed = yield* outermostOf(shown, reader.language);
  const entry = yield* entryOf(reader.language);
  const found = yield* read
    .select({ ...listed, categoryId: articles.categoryId })
    .from(articles)
    .where(and(isFor(reader, sections), match.value.where))
    .orderBy(...match.value.orderBy, asc(articles.id))
    .limit(mostFound);
  const files = yield* Downloads.search(reader, wanted, sections);
  return {
    articles: Array.getSomes(Array.map(found, ({ categoryId, ...article }) => placed(categoryId, entry(article)))),
    downloads: Array.getSomes(Array.map(files, (file) => placed(file.categoryId, file.entry))),
  } satisfies Findings;
});

/** So many articles can be looked through at a glance. */
const mostOffered = 10;

/**
 * Some articles for whoever answers a reader, with their texts: those with the words that are looked for, or else those
 * that are read most. Each is one that the reader can open.
 */
export const offered = Effect.fn("Content.offered")(function* (wanted: string, reader: Reader) {
  const { read } = yield* Database;
  const match = matching(articles.searchable, wanted);
  const shown = yield* shownSections(reader);
  const placed = yield* outermostOf(shown, reader.language);
  const inLanguage = yield* reading(reader.language);
  const found = yield* read
    .select(Struct.pick(articles, ["body", "categoryId", "id", "title"]))
    .from(articles)
    .where(and(isFor(reader, Array.map(shown, Struct.get("id"))), Option.getOrUndefined(match)?.where))
    .orderBy(
      ...Option.match(match, { onNone: () => [desc(articles.views)], onSome: ({ orderBy }) => orderBy }),
      asc(articles.id),
    )
    .limit(mostOffered);
  return Array.getSomes(
    Array.map(found, ({ body, categoryId, id, title }) =>
      placed(categoryId, { id, title: inLanguage(title), body: inLanguage(body) }),
    ),
  );
});

/** For how many days staff see what was looked for and not found. */
export const missedFor = 30;

/** What people type in one go differs in what nobody means by it. */
const plain = (wanted: string) => pipe(wanted, String.toLowerCase, String.replaceAll(/\s+/g, " "), String.trim);

/** Notes what a reader has looked for if there is nothing for it. A visitor counts once a day, and with twenty searches at most. */
export const missed = Effect.fn("Content.missed")(function* (wanted: string, reader: Reader) {
  const { ip } = columns(yield* Actor);
  const visitor = Limits.visitorOf(ip);
  const looked = plain(wanted);
  if (Array.isReadonlyArrayEmpty(wordsOf(looked))) return;
  if (!(yield* Limits.isWithin(["missed", visitor], { limit: 20, window: "1 day" }))) return;
  if (!(yield* Limits.isFirst(["missed", looked, visitor], "1 day"))) return;
  yield* operation(
    Effect.gen(function* () {
      const found = yield* search(looked, reader);
      if (Array.isReadonlyArrayNonEmpty([...found.articles, ...found.downloads])) return;
      const { now, today } = yield* Office;
      const writer = yield* Writer;
      yield* writer
        .insert(missedSearches)
        .values({ day: today, language: reader.language, search: looked, lastAt: now })
        .onConflictDoUpdate({
          target: [missedSearches.day, missedSearches.language, missedSearches.search],
          set: { times: sql`${missedSearches.times} + 1`, lastAt: now },
        });
    }),
  );
});

/** What readers looked for and did not find, the most frequent first. */
export const missedSearchList = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const times = sql<number>`sum(${missedSearches.times})::int`;
  const lastAt = sql`max(${missedSearches.lastAt})`.mapWith(missedSearches.lastAt);
  return yield* read
    .select({ search: missedSearches.search, language: missedSearches.language, times, lastAt })
    .from(missedSearches)
    .where(gt(missedSearches.day, addDays(today, -missedFor)))
    .groupBy(missedSearches.search, missedSearches.language)
    .orderBy(desc(times), desc(lastAt), missedSearches.search)
    .limit(mostFound);
}).pipe(Effect.withSpan("Content.missedSearchList"));

const mostRelated = 5;

/** The articles that share the most tags with one, and of those the ones that are read the most. */
const relatedTo = Effect.fnUntraced(function* (
  { id, tags: own }: Pick<typeof articles.$inferSelect, "id" | "tags">,
  reader: Reader,
) {
  if (Array.isReadonlyArrayEmpty(own)) return [];
  const { read } = yield* Database;
  const sections = Array.map(yield* shownSections(reader), Struct.get("id"));
  const shared = sql<number>`(select count(*) from jsonb_array_elements_text(${articles.tags}) as tag where ${inArray(sql`tag`, [...own])})`;
  const found = yield* read
    .select(listed)
    .from(articles)
    .where(and(ne(articles.id, id), sql`${shared} > 0`, isFor(reader, sections)))
    .orderBy(desc(shared), desc(articles.views), articles.id)
    .limit(mostRelated);
  return Array.map(found, yield* entryOf(reader.language));
});

/** Everything that visitors can read by itself, for whoever makes a map of the pages. */
export const readable = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const visitor: Reader = { language: settings.language, customer: null };
  const shown = Array.map(yield* shownSections(visitor), Struct.get("id"));
  return {
    sections: shown,
    articles: yield* read.query.articles.findMany({
      columns: { id: true, updatedAt: true },
      where: { readers: { in: [...audiences(visitor)] }, categoryId: { in: shown } },
      orderBy: { id: "asc" },
    }),
    announcements: yield* read.query.announcements.findMany({
      columns: { id: true, publishedAt: true },
      where: yield* announced,
      orderBy: { id: "asc" },
    }),
  };
});

/** An article that a reader can see, and its section. */
const shownArticle = Effect.fnUntraced(function* (id: ArticleId, reader: Reader) {
  const { read } = yield* Database;
  const found = yield* asked(read.query.articles.findFirst({ where: { id }, columns: { searchable: false } }));
  const { path } = yield* admitted(found, reader);
  return { ...found, path };
});

export const article = Effect.fn("Content.article")(function* (id: ArticleId, reader: Reader) {
  const inLanguage = yield* reading(reader.language);
  const { settings } = yield* Office;
  const found = yield* shownArticle(id, reader);
  const { searchTexts } = found;
  const written = (text: Translated) => find(text, [reader.language, settings.language])?.text ?? null;
  return {
    ...Struct.pick(found, ["id", "tags", "updatedAt"]),
    title: inLanguage(found.title),
    body: inLanguage(found.body),
    searchTexts: { title: written(searchTexts.title), description: written(searchTexts.description) },
    path: Array.map(found.path, (category) => ({ id: category.id, name: inLanguage(category.name) })),
    related: yield* relatedTo(found, reader),
    files: yield* Downloads.some(reader, Array.getSomes(Array.map(linksOf(inLanguage(found.body).text), downloadAt))),
    votes: Struct.pick(found, ["useful", "useless"]),
  };
});

/** Counts something about an article. A visitor counts once a day, however often they read it or change their mind. */
const counted = Effect.fnUntraced(function* (
  id: ArticleId,
  reader: Reader,
  kind: "view" | "vote",
  what: keyof ArticleCounts,
) {
  const { ip } = columns(yield* Actor);
  if (!(yield* Limits.isFirst([kind, id, Limits.visitorOf(ip)], "1 day"))) return;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* shownArticle(id, reader);
      yield* writer
        .update(articles)
        .set({ [what]: sql`${articles[what]} + 1` })
        .where(eq(articles.id, id));
    }),
  );
});

export const countView = (id: ArticleId, reader: Reader) => counted(id, reader, "view", "views");

/** A reader says whether an article helped. */
export const vote = (id: ArticleId, isUseful: boolean, reader: Reader) =>
  counted(id, reader, "vote", isUseful ? "useful" : "useless");

/** Sets how often an article was read and helped, such as after it came from elsewhere or has become another one. */
export const setCounts = Effect.fn("Content.setCounts")(function* (id: ArticleId, counts: ArticleCounts) {
  const writer = yield* Writer;
  const { title } = yield* asked(
    first(writer.update(articles).set(counts).where(eq(articles.id, id)).returning({ title: articles.title })),
  );
  yield* log("RecordSaved", "article", title);
});
