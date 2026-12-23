/**
 * What the operator publishes: announcements and the knowledge base. Staff
 * edit the texts in every language; a reader gets each in their own, or else
 * in another one that there is.
 */
import { and, asc, count, desc, eq, inArray, lte, ne, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Order, pipe, Struct } from "effect";

import type { Activity, RecordKind } from "#domain/Activity";
import type {
  AnnouncementFilter,
  AnnouncementInput,
  ArticleCounts,
  ArticleEntry,
  ArticleFilter,
  ArticleInput,
  CategoryInput,
  Findings,
  HelpFilter,
  Section,
} from "#domain/Content";
import type { AnnouncementId, ArticleId, CategoryId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { pageOf, size } from "#domain/Page";
import type { Tag } from "#domain/Text";
import { find, type Translated } from "#domain/Translated";

import { Actor, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { isAfter } from "./database/Paging.ts";
import * as tables from "./database/schema/index.ts";
import { matching, searchableOf } from "./database/Words.ts";
import * as Downloads from "./Downloads.ts";
import * as Limits from "./Limits.ts";
import { asked, audit, first, known, Office, officeWording, operation } from "./Operation.ts";
import { admitted, audiences, type Reader, reading, shownSections } from "./Readers.ts";
import { wordingFor } from "./Wording.ts";

const { announcements, articles, categories } = tables;

type Change = Extract<Activity, { readonly record: RecordKind }>["_tag"];

/** Writes into the log what was done to a text, by its name in the operator's own language. */
const log = Effect.fnUntraced(function* (change: Change, record: RecordKind, name: Translated) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: change, record, name: translate(name) });
});

const newest = { limit: size + 1 } as const;

export const addAnnouncement = Effect.fn("Content.addAnnouncement")(function* (input: AnnouncementInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(announcements).values(input).returning({ id: announcements.id })));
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

export const announcement = Effect.fn("Content.announcement")(function* (id: AnnouncementId, language: Language) {
  const { read } = yield* Database;
  const found = yield* asked(read.query.announcements.findFirst({ where: { id, ...(yield* announced) } }));
  return (yield* announcementView(language))(found);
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
    columns: { id: true, categoryId: true, position: true, title: true },
  });
  const files = yield* Downloads.listIn(reader, Array.map(shown, Struct.get("id")));
  const articlesIn = (id: CategoryId): ReadonlyArray<ArticleEntry> =>
    pipe(
      Array.filter(found, ({ categoryId }) => categoryId === id),
      Array.map(({ id: each, position, title }) => ({ id: each, position, title: inLanguage(title) })),
      Array.sortWith(({ position, title }) => ({ position, name: title.text }), order),
      Array.map(Struct.pick(["id", "title"])),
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

const entryOf = (language: Language) =>
  Effect.map(
    reading(language),
    (read) =>
      ({ id, title }: Pick<typeof articles.$inferSelect, "id" | "title">): ArticleEntry => ({ id, title: read(title) }),
  );

/** Whether an article is in one of these sections and for a reader. */
const isFor = (reader: Reader, sections: ReadonlyArray<CategoryId>) =>
  and(inArray(articles.readers, audiences(reader)), inArray(articles.categoryId, [...sections]));

/** What has the words that a reader looks for, in any language, the best first, or the articles that have a tag. */
export const search = Effect.fn("Content.search")(function* ({ search: wanted = "", tag }: HelpFilter, reader: Reader) {
  const { read } = yield* Database;
  const sections = Array.map(yield* shownSections(reader), Struct.get("id"));
  const match = matching(articles.searchable, wanted);
  if (Option.isNone(match) && tag === undefined) return { articles: [], downloads: [] };
  const found = yield* read
    .select({ id: articles.id, title: articles.title })
    .from(articles)
    .where(
      and(
        isFor(reader, sections),
        tag === undefined ? undefined : sql`${articles.tags} ? ${tag}`,
        Option.getOrUndefined(Option.map(match, Struct.get("where"))),
      ),
    )
    .orderBy(
      ...Option.match(match, { onNone: () => [articles.position], onSome: Struct.get("orderBy") }),
      asc(articles.id),
    )
    .limit(mostFound);
  return {
    articles: Array.map(found, yield* entryOf(reader.language)),
    downloads: tag === undefined ? yield* Downloads.search(reader, wanted, sections) : [],
  } satisfies Findings;
});

const mostTags = 50;

/** The tags of the articles that a reader sees, the most common first. */
export const tags = Effect.fn("Content.tags")(function* (reader: Reader) {
  const { read } = yield* Database;
  const sections = Array.map(yield* shownSections(reader), Struct.get("id"));
  const tag = sql<Tag>`tag`;
  return yield* read
    .select({ tag, articles: count() })
    .from(articles)
    .crossJoin(sql`lateral jsonb_array_elements_text(${articles.tags}) as tag`)
    .where(isFor(reader, sections))
    .groupBy(tag)
    .orderBy(desc(count()), tag)
    .limit(mostTags);
});

/** Fewer articles than these are all seen at a glance. */
const many = 10;
const few = 5;

/** The articles that are read the most, if a reader sees so many that they need a place to begin. */
export const mostRead = Effect.fn("Content.mostRead")(function* (reader: Reader) {
  const { read } = yield* Database;
  const sections = Array.map(yield* shownSections(reader), Struct.get("id"));
  const found = yield* read
    .select({
      id: articles.id,
      title: articles.title,
      views: articles.views,
      isAmongMany: sql<boolean>`count(*) over () >= ${many}`,
    })
    .from(articles)
    .where(isFor(reader, sections))
    .orderBy(desc(articles.views), articles.id)
    .limit(few);
  return Array.map(
    Array.filter(found, ({ isAmongMany, views }) => isAmongMany && views > 0),
    yield* entryOf(reader.language),
  );
});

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
    .select({ id: articles.id, title: articles.title })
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
    votes: { all: found.useful + found.useless, useful: found.useful },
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
