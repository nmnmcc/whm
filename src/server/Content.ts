/**
 * What the operator publishes: announcements, the knowledge base, and the
 * state of the network. Staff edit the texts in every language; a reader gets
 * each in their own, or else in another one that there is.
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Array, Effect, HashMap, Option, Order, pipe, Predicate, Struct } from "effect";

import type { Activity, RecordKind } from "#domain/Activity";
import type {
  AnnouncementInput,
  ArticleEntry,
  ArticleFilter,
  ArticleInput,
  CategoryInput,
  NetworkIssueInput,
  Section,
} from "#domain/Content";
import { NotFound } from "#domain/Errors";
import type { AnnouncementId, ArticleId, CategoryId, NetworkIssueId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { pageOf, size } from "#domain/Page";
import { find, type Found, type Translated } from "#domain/Translated";

import { Actor, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { isAfter } from "./database/Paging.ts";
import * as tables from "./database/schema/index.ts";
import { folded, matching } from "./database/Words.ts";
import * as Limits from "./Limits.ts";
import { asked, audit, first, known, Office, officeWording, operation } from "./Operation.ts";
import { wordingFor } from "./Wording.ts";

const { announcements, articles, categories, networkIssues } = tables;

type Change = Extract<Activity, { readonly record: RecordKind }>["_tag"];

/** Writes into the log what was done to a text, by its name in the operator's own language. */
const log = Effect.fnUntraced(function* (change: Change, record: RecordKind, name: Translated) {
  const { translate } = yield* officeWording;
  yield* audit({ _tag: change, record, name: translate(name) });
});

/** Chooses for each text the language to show it in. */
const reading = (language: Language) =>
  Effect.map(
    Office,
    ({ settings }) =>
      (text: Translated): Found =>
        find(text, [language, settings.language]) ?? { text: "", language },
  );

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
  yield* asked(
    first(writer.update(announcements).set(input).where(eq(announcements.id, id)).returning({ id: announcements.id })),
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
  return ({ body, id, publishedAt, title }: typeof announcements.$inferSelect) => ({
    id,
    publishedAt,
    title: read(title),
    body: read(body),
  });
});

/** The announcements that everybody can read, the latest first. */
export const announcementList = Effect.fn("Content.announcementList")(function* (
  language: Language,
  before?: AnnouncementId,
) {
  const { read } = yield* Database;
  const found = yield* read.query.announcements.findMany({
    ...latestAnnouncements,
    where: { ...(yield* announced), ...announcementsAfter(before) },
  });
  return pageOf(Array.map(found, yield* announcementView(language)));
});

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

/** All sections of the knowledge base, for staff. */
export const categoryRecords = Database.use(({ read }) =>
  read.query.categories.findMany({ orderBy: { position: "asc", id: "asc" } }),
).pipe(Effect.withSpan("Content.categoryRecords"));

const inEvery = (text: Translated) =>
  Array.flatMap(Language.literals, (language) => Array.fromNullishOr(text[language]));

/** The texts of an article as a search compares them. Titles come first, because what is found there counts most. */
const searchableOf = ({ body, title }: ArticleInput): string =>
  folded(Array.join([...inEvery(title), ...inEvery(body)], "\n"));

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

type Category = typeof categories.$inferSelect;

/** The sections that readers see, each with those that lead to it. One in a hidden section is hidden as well. */
const shownSections = Effect.map(categoryRecords, (all) => {
  const byId = HashMap.fromIterable(Array.map(all, (category) => [category.id, category] as const));
  const pathTo = (category: Category): Option.Option<Array.NonEmptyReadonlyArray<Category>> =>
    category.hidden
      ? Option.none()
      : Predicate.isNull(category.parentId)
        ? Option.some([category])
        : HashMap.get(byId, category.parentId).pipe(Option.flatMap(pathTo), Option.map(Array.append(category)));
  return Array.getSomes(Array.map(all, (category) => Option.map(pathTo(category), (path) => ({ ...category, path }))));
});

interface Placed {
  readonly position: number;
  readonly name: Found;
}

/** The whole knowledge base as readers see it: sections within sections, and the articles in each. */
export const knowledgeBase = Effect.fn("Content.knowledgeBase")(function* (language: Language) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const inLanguage = yield* reading(language);
  const { format } = wordingFor({ language, region: null, timeZone: null }, settings);
  const inOrder = Order.combine(
    Order.mapInput(Order.Number, ({ position }: Placed) => position),
    Order.mapInput(format.order, ({ name }: Placed) => name.text),
  );
  const shown = yield* shownSections;
  const found = yield* read.query.articles.findMany({
    where: { hidden: false },
    columns: { id: true, categoryId: true, title: true },
  });
  const articlesIn = (id: CategoryId): ReadonlyArray<ArticleEntry> =>
    pipe(
      Array.filter(found, ({ categoryId }) => categoryId === id),
      Array.map((article) => ({ id: article.id, title: inLanguage(article.title) })),
      Array.sortWith(({ title }) => title.text, format.order),
    );
  const sectionsIn = (parent: CategoryId | null): ReadonlyArray<Section> =>
    pipe(
      Array.filter(shown, ({ parentId }) => parentId === parent),
      Array.map(({ id, name, position }) => ({ id, position, name: inLanguage(name) })),
      Array.sortBy(inOrder),
      Array.map(({ id, name }) => ({ id, name, articles: articlesIn(id), sections: sectionsIn(id) })),
    );
  return sectionsIn(null);
});

const mostFound = 50;

/** The articles that have what a reader looks for, in any language, the best ones first. */
export const search = Effect.fn("Content.search")(function* (wanted: string, language: Language) {
  const { read } = yield* Database;
  const inLanguage = yield* reading(language);
  const match = matching(articles.searchable, wanted);
  if (Option.isNone(match)) return [];
  const { orderBy, where } = match.value;
  const shown = Array.map(yield* shownSections, ({ id }) => id);
  const found = yield* read
    .select({ id: articles.id, title: articles.title })
    .from(articles)
    .where(and(eq(articles.hidden, false), inArray(articles.categoryId, shown), where))
    .orderBy(...orderBy, asc(articles.id))
    .limit(mostFound);
  return Array.map(found, ({ id, title }): ArticleEntry => ({ id, title: inLanguage(title) }));
});

/** Everything that visitors can read by itself, for whoever makes a map of the pages. */
export const readable = Effect.gen(function* () {
  const { read } = yield* Database;
  const shown = Array.map(yield* shownSections, ({ id }) => id);
  return {
    sections: shown,
    articles: yield* read.query.articles.findMany({
      columns: { id: true, updatedAt: true },
      where: { hidden: false, categoryId: { in: shown } },
      orderBy: { id: "asc" },
    }),
    announcements: yield* read.query.announcements.findMany({
      columns: { id: true, publishedAt: true },
      where: yield* announced,
      orderBy: { id: "asc" },
    }),
  };
});

/** An article that readers can see, and the sections that lead to it. */
const shownArticle = Effect.fnUntraced(function* (id: ArticleId) {
  const { read } = yield* Database;
  const found = yield* asked(read.query.articles.findFirst({ where: { id, hidden: false } }));
  const section = Array.findFirst(yield* shownSections, ({ id: each }) => each === found.categoryId);
  return Option.isSome(section) ? { ...found, path: section.value.path } : yield* new NotFound();
});

export const article = Effect.fn("Content.article")(function* (id: ArticleId, language: Language) {
  const inLanguage = yield* reading(language);
  const { settings } = yield* Office;
  const { body, path, searchTexts, title, updatedAt } = yield* shownArticle(id);
  const written = (text: Translated) => find(text, [language, settings.language])?.text ?? null;
  return {
    id,
    title: inLanguage(title),
    body: inLanguage(body),
    searchTexts: { title: written(searchTexts.title), description: written(searchTexts.description) },
    updatedAt,
    path: Array.map(path, (category) => ({ id: category.id, name: inLanguage(category.name) })),
  };
});

/** Counts that an article was read or that it helped. A visitor counts once a day. */
export const count = Effect.fn("Content.count")(function* (id: ArticleId, what: "useful" | "views") {
  const { ip } = columns(yield* Actor);
  const isNew = yield* Limits.isFirst([what, id, Limits.visitorOf(ip)], "1 day");
  if (!isNew) return;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* shownArticle(id);
      yield* writer
        .update(articles)
        .set({ [what]: sql`${articles[what]} + 1` })
        .where(eq(articles.id, id));
    }),
  );
});

export const addNetworkIssue = Effect.fn("Content.addNetworkIssue")(function* (input: NetworkIssueInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(networkIssues).values(input).returning({ id: networkIssues.id })));
  yield* log("RecordSaved", "networkIssue", input.title);
  return id;
});

export const editNetworkIssue = Effect.fn("Content.editNetworkIssue")(function* (
  id: NetworkIssueId,
  input: NetworkIssueInput,
) {
  const writer = yield* Writer;
  yield* asked(
    first(writer.update(networkIssues).set(input).where(eq(networkIssues.id, id)).returning({ id: networkIssues.id })),
  );
  yield* log("RecordSaved", "networkIssue", input.title);
});

export const removeNetworkIssue = Effect.fn("Content.removeNetworkIssue")(function* (id: NetworkIssueId) {
  const writer = yield* Writer;
  const { title } = yield* asked(
    first(writer.delete(networkIssues).where(eq(networkIssues.id, id)).returning({ title: networkIssues.title })),
  );
  yield* log("RecordDeleted", "networkIssue", title);
});

/** The troubles of the network and the work on it, for staff. What begins last comes first. */
export const networkIssueRecords = Effect.fn("Content.networkIssueRecords")(function* (before?: NetworkIssueId) {
  const { read } = yield* Database;
  const found = yield* read.query.networkIssues.findMany({
    ...newest,
    where:
      before === undefined
        ? {}
        : {
            RAW: ({ id, startsAt }) =>
              isAfter(
                { id, at: startsAt },
                { table: networkIssues, id: networkIssues.id, at: networkIssues.startsAt },
                before,
              ),
          },
    orderBy: { startsAt: "desc", id: "desc" },
  });
  return pageOf(found);
});

/** The same for everybody, also what is resolved by now. */
export const networkIssueList = Effect.fn("Content.networkIssueList")(function* (
  language: Language,
  before?: NetworkIssueId,
) {
  const inLanguage = yield* reading(language);
  const { entries, isLast } = yield* networkIssueRecords(before);
  return {
    isLast,
    entries: Array.map(entries, (issue) => ({
      ...Struct.omit(issue, ["serverId"]),
      title: inLanguage(issue.title),
      body: inLanguage(issue.body),
    })),
  };
});
