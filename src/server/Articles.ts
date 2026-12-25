/**
 * The articles of the help, as staff write them. The article itself holds what readers see. What is written of it in the
 * meantime waits in a draft, language by language, until somebody publishes it.
 */
import { and, desc, eq, exists, gt, inArray, isNull, lt, lte, notInArray, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Record, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import {
  type ArticleSource,
  type ArticleText,
  type ArticleTextInput,
  inParagraphs,
  progressOf,
} from "#domain/ArticleTexts";
import type {
  ArticleCounts,
  ArticleFigures,
  ArticleFilter,
  ArticleInput,
  ArticleRecord,
  ArticleSettings,
  ArticleState,
  ArticleTranslation,
  Publication,
  StaffArticleEntry,
} from "#domain/Content";
import type { AdminId, ArticleId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { pageOf, size } from "#domain/Page";
import type { Translated } from "#domain/Translated";

import { actingAdmin } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { admins, articleDrafts, articles, articleTexts } from "./database/schema/index.ts";
import { matching, searchableOf } from "./database/Words.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known, Office, officeWording } from "./Operation.ts";

interface Texts {
  readonly title: Translated;
  readonly body: Translated;
}

const languagesOf = ({ body, title }: Texts): ReadonlyArray<Language> =>
  Array.filter(Language.literals, (language) => title[language] !== undefined || body[language] !== undefined);

/** Texts with the one empty line between their paragraphs that comparing them asks for. */
const settled = <A extends Texts>(input: A): A => ({
  ...input,
  body: Array.reduce(languagesOf(input), input.body, (all, language) => {
    const text = all[language];
    return text === undefined ? all : { ...all, [language]: inParagraphs(text) };
  }),
});

type Origin = Pick<typeof articleTexts.$inferSelect, "language" | "source">;

/** The language that the others are translated from: that of the text that is no translation, or else that of the operator. */
const originalOf = (texts: Texts, origins: ReadonlyArray<Origin>, house: Language): Language => {
  const languages = languagesOf(texts);
  return pipe(
    Array.findFirst(origins, ({ language, source }) => source === null && Array.contains(languages, language)),
    Option.map(Struct.get("language")),
    Option.orElse(() => Array.findFirst(languages, (language) => language === house)),
    Option.orElse(() => Array.head(languages)),
    Option.getOrElse(() => house),
  );
};

const sourceIn = ({ body, title }: Texts, language: Language): ArticleSource => ({
  language,
  title: title[language] ?? "",
  body: body[language] ?? "",
});

/** Writes into the log what was done to an article, by its name in the operator's own language. */
const log = Effect.fnUntraced(function* (
  { id, title }: { readonly id: ArticleId; readonly title: Translated },
  entry: (about: { readonly articleId: ArticleId; readonly name: string }) => Activity,
) {
  const { translate } = yield* officeWording;
  yield* audit(entry({ articleId: id, name: translate(title) }));
});

/** An article that nobody else changes until the operation is over. */
const locked = Effect.fnUntraced(function* (id: ArticleId) {
  const writer = yield* Writer;
  const { settings } = yield* Office;
  const found = yield* asked(first(writer.select().from(articles).where(eq(articles.id, id)).for("update")));
  const origins = yield* writer.select().from(articleTexts).where(eq(articleTexts.articleId, id));
  return { ...found, original: originalOf(found, origins, settings.language) };
});

/** Whether readers see an article already, as far as it depends on the time. */
const publicationOf = Effect.map(
  Office,
  ({ now }) =>
    ({ publishedAt }: Pick<typeof articles.$inferSelect, "publishedAt">): Publication =>
      publishedAt === null ? "draft" : DateTime.isGreaterThan(publishedAt, now) ? "planned" : "published",
);

interface Written {
  readonly language: Language;
  readonly source: ArticleSource | null;
  readonly adminId: AdminId | null;
  readonly changedAt: DateTime.Utc;
}

/** Notes who has written some texts of an article, and from what. What was a draft of them is over. */
const note = Effect.fnUntraced(function* (articleId: ArticleId, texts: ReadonlyArray<Written>) {
  const writer = yield* Writer;
  if (Array.isReadonlyArrayEmpty(texts)) return;
  yield* writer
    .insert(articleTexts)
    .values(Array.map(texts, (text) => ({ articleId, ...text })))
    .onConflictDoUpdate({
      target: [articleTexts.articleId, articleTexts.language],
      set: { source: sql`excluded.source`, adminId: sql`excluded.admin_id`, changedAt: sql`excluded.changed_at` },
    });
  yield* writer
    .delete(articleDrafts)
    .where(
      and(
        eq(articleDrafts.articleId, articleId),
        inArray(articleDrafts.language, Array.map(texts, Struct.get("language"))),
      ),
    );
});

/** Drops what is known of languages in which there is no text any more. */
const forget = Effect.fnUntraced(function* (articleId: ArticleId, kept: ReadonlyArray<Language>) {
  const writer = yield* Writer;
  yield* writer
    .delete(articleTexts)
    .where(and(eq(articleTexts.articleId, articleId), notInArray(articleTexts.language, [...kept])));
  yield* writer
    .delete(articleDrafts)
    .where(and(eq(articleDrafts.articleId, articleId), notInArray(articleDrafts.language, [...kept])));
});

/** Notes some languages of texts that were given together. Each is translated from the original as it is in them. */
const noteTogether = Effect.fnUntraced(function* (
  id: ArticleId,
  texts: Texts,
  original: Language,
  languages: ReadonlyArray<Language>,
) {
  const { now: changedAt } = yield* Office;
  const adminId = yield* actingAdmin;
  const source = sourceIn(texts, original);
  yield* note(
    id,
    Array.map(languages, (language) => ({
      language,
      adminId,
      changedAt,
      // Nobody has translated the text of one that has only a title.
      source: language === original ? null : texts.body[language] === undefined ? { ...source, body: "" } : source,
    })),
  );
});

export const add = Effect.fn("Articles.add")(function* (given: ArticleInput) {
  const writer = yield* Writer;
  const { now, settings } = yield* Office;
  const input = settled(given);
  const { id } = yield* known(
    first(
      writer
        .insert(articles)
        .values({ ...input, searchable: searchableOf(input), updatedAt: now })
        .returning({ id: articles.id }),
    ),
  );
  yield* noteTogether(id, input, originalOf(input, [], settings.language), languagesOf(input));
  yield* log({ id, title: input.title }, (about) => ({ _tag: "ArticleSaved", ...about }));
  return id;
});

/** Changes an article as a whole, as programs do that know all of its texts. Readers see it at once. */
export const edit = Effect.fn("Articles.edit")(function* (id: ArticleId, given: ArticleInput) {
  const writer = yield* Writer;
  const { now, settings } = yield* Office;
  const before = yield* locked(id);
  const input = settled(given);
  yield* writer
    .update(articles)
    .set({ ...input, searchable: searchableOf(input), updatedAt: now })
    .where(eq(articles.id, id));
  const languages = languagesOf(input);
  const original = originalOf(input, [{ language: before.original, source: null }], settings.language);
  yield* forget(id, languages);
  yield* noteTogether(
    id,
    input,
    original,
    Array.filter(
      languages,
      (language) =>
        // Another original than before is no translation any more.
        (language === original && original !== before.original) ||
        input.title[language] !== before.title[language] ||
        input.body[language] !== before.body[language],
    ),
  );
  yield* log({ id, title: input.title }, (about) => ({ _tag: "ArticleSaved", ...about }));
});

/** Changes where an article stands, who sees it and from when on. Its texts stay. */
export const settle = Effect.fn("Articles.settle")(function* (id: ArticleId, settings: ArticleSettings) {
  const writer = yield* Writer;
  const found = yield* locked(id);
  yield* writer
    .update(articles)
    .set({ ...settings, searchable: searchableOf({ ...found, tags: settings.tags }) })
    .where(eq(articles.id, id));
  yield* log(found, (about) => ({ _tag: "ArticleSaved", ...about }));
});

/** Has the article itself have some texts, which readers see as soon as they see the article. */
const put = Effect.fnUntraced(function* (
  { id, ...found }: typeof articles.$inferSelect,
  texts: ReadonlyArray<Written & { readonly text: ArticleText }>,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const title = Array.reduce(texts, found.title, (all, { language, text }) => ({ ...all, [language]: text.title }));
  const body = Array.reduce(texts, found.body, (all, { language, text }) => ({ ...all, [language]: text.body }));
  yield* writer
    .update(articles)
    .set({ title, body, searchable: searchableOf({ title, body, tags: found.tags }), updatedAt: now })
    .where(eq(articles.id, id));
  yield* note(id, Array.map(texts, Struct.pick(["adminId", "changedAt", "language", "source"])));
  return title;
});

/** Writes the text of one language. It is a draft if readers see the article, and stands in the article itself otherwise. */
export const write = Effect.fn("Articles.write")(function* (
  id: ArticleId,
  language: Language,
  { basis, body, title }: ArticleTextInput,
) {
  const writer = yield* Writer;
  const { now: changedAt } = yield* Office;
  const adminId = yield* actingAdmin;
  const found = yield* locked(id);
  const now = sourceIn(found, found.original);
  const source =
    language === found.original
      ? null
      : { ...now, ...(basis === undefined ? {} : { title: basis.title, body: inParagraphs(basis.body) }) };
  const text = { title, body: inParagraphs(body), source };
  if ((yield* publicationOf)(found) === "published") {
    yield* writer
      .insert(articleDrafts)
      .values({ articleId: id, language, text, adminId, changedAt })
      .onConflictDoUpdate({
        target: [articleDrafts.articleId, articleDrafts.language],
        set: { text, adminId, changedAt },
      });
  } else yield* put(found, [{ language, text, source, adminId, changedAt }]);
  yield* log(found, (about) => ({ _tag: "ArticleWritten", ...about, language }));
});

/** Takes back what was written in one language and not published. */
export const undo = Effect.fn("Articles.undo")(function* (id: ArticleId, language: Language) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .delete(articleDrafts)
        .where(and(eq(articleDrafts.articleId, id), eq(articleDrafts.language, language)))
        .returning({ articleId: articleDrafts.articleId }),
    ),
  );
});

/** Has readers see the article from now on, with all that was written of it. */
export const publish = Effect.fn("Articles.publish")(function* (id: ArticleId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const found = yield* locked(id);
  const drafts = yield* writer.select().from(articleDrafts).where(eq(articleDrafts.articleId, id));
  const wasPublished = (yield* publicationOf)(found) === "published";
  if (wasPublished && Array.isReadonlyArrayEmpty(drafts)) return;
  const title = yield* put(
    found,
    Array.map(drafts, ({ text, ...draft }) => ({ ...draft, text, source: text.source })),
  );
  if (!wasPublished) yield* writer.update(articles).set({ publishedAt: now }).where(eq(articles.id, id));
  const languages = wasPublished ? Array.map(drafts, Struct.get("language")) : languagesOf({ title, body: found.body });
  yield* log({ id, title }, (about) => ({
    _tag: "ArticlePublished",
    ...about,
    languages: Array.filter(Language.literals, (language) => Array.contains(languages, language)),
  }));
});

/** Deletes a translation, with what was written of it since. */
export const removeText = Effect.fn("Articles.removeText")(function* (id: ArticleId, language: Language) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const found = yield* locked(id);
  if (language === found.original) return yield* refuse("article_original");
  const texts = { title: Struct.omit(found.title, [language]), body: Struct.omit(found.body, [language]) };
  yield* writer
    .update(articles)
    .set({ ...texts, searchable: searchableOf({ ...texts, tags: found.tags }), updatedAt: now })
    .where(eq(articles.id, id));
  yield* forget(
    id,
    Array.filter(Language.literals, (one) => one !== language),
  );
  return yield* log(found, (about) => ({ _tag: "TranslationRemoved", ...about, language }));
});

export const remove = Effect.fn("Articles.remove")(function* (id: ArticleId) {
  const writer = yield* Writer;
  const { translate } = yield* officeWording;
  const { title } = yield* asked(
    first(writer.delete(articles).where(eq(articles.id, id)).returning({ title: articles.title })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "article", name: translate(title) });
});

/** Sets how often an article was read and helped, such as after it came from elsewhere or has become another one. */
export const setCounts = Effect.fn("Articles.setCounts")(function* (id: ArticleId, counts: ArticleCounts) {
  const writer = yield* Writer;
  const found = yield* asked(
    first(
      writer
        .update(articles)
        .set(counts)
        .where(eq(articles.id, id))
        .returning(Struct.pick(articles, ["id", "title"])),
    ),
  );
  yield* log(found, (about) => ({ _tag: "ArticleSaved", ...about }));
});

/** Whether the original of a translation says something else by now than when it was translated. */
const isOutdated = sql<boolean>`(${sql.join(
  Array.map([articles.title, articles.body], (texts, index) => {
    const part = index === 0 ? sql`'title'` : sql`'body'`;
    // Without a text in that language any more there is nothing to compare with.
    return sql`coalesce(${articleTexts.source} ->> ${part} <> ${texts} ->> (${articleTexts.source} ->> 'language'), false)`;
  }),
  sql` or `,
)})`;

const hasOutdated = Effect.map(Database, ({ read }) =>
  exists(
    read
      .select({ one: sql`1` })
      .from(articleTexts)
      .where(and(eq(articleTexts.articleId, articles.id), isOutdated)),
  ),
);

/** What an article is in such a state by. */
const inState = Effect.gen(function* () {
  const { now } = yield* Office;
  return {
    draft: isNull(articles.publishedAt),
    planned: gt(articles.publishedAt, now),
    published: lte(articles.publishedAt, now),
    outdated: yield* hasOutdated,
  } satisfies { readonly [state in ArticleState]: unknown };
});

/** The articles for staff, the newest first. */
export const list = Effect.fn("Articles.list")(function* (filter: ArticleFilter) {
  const { read } = yield* Database;
  const states = yield* inState;
  const { before, categoryId, language, readers, search = "", state, writer } = filter;
  const isWrittenBy = (adminId: AdminId) =>
    exists(
      read
        .select({ one: sql`1` })
        .from(articleTexts)
        .where(
          and(eq(articleTexts.articleId, articles.id), isNull(articleTexts.source), eq(articleTexts.adminId, adminId)),
        ),
    );
  const found = yield* read
    .select(
      Struct.pick(articles, [
        "categoryId",
        "id",
        "publishedAt",
        "readers",
        "title",
        "updatedAt",
        "useful",
        "useless",
        "views",
      ]),
    )
    .from(articles)
    .where(
      and(
        before === undefined ? undefined : lt(articles.id, before),
        categoryId === undefined ? undefined : eq(articles.categoryId, categoryId),
        readers === undefined ? undefined : eq(articles.readers, readers),
        language === undefined ? undefined : sql`${articles.title} ? ${language}`,
        state === undefined ? undefined : states[state],
        writer === undefined ? undefined : isWrittenBy(writer),
        Option.getOrUndefined(matching(articles.searchable, search))?.where,
      ),
    )
    .orderBy(desc(articles.id))
    .limit(size + 1);
  const page = pageOf(found);
  const stateOf = yield* publicationOf;
  const outdated = yield* read
    .select({ articleId: articleTexts.articleId, language: articleTexts.language })
    .from(articleTexts)
    .innerJoin(articles, eq(articles.id, articleTexts.articleId))
    .where(and(inArray(articles.id, Array.map(page.entries, Struct.get("id"))), isOutdated));
  return {
    ...page,
    entries: Array.map(page.entries, (article): StaffArticleEntry => ({
      ...article,
      state: stateOf(article),
      languages: pipe(
        Array.filter(Language.literals, (one) => article.title[one] !== undefined),
        Array.map((one) => ({
          language: one,
          isOutdated: Array.some(outdated, (each) => each.articleId === article.id && each.language === one),
        })),
      ),
    })),
  };
});

/** How many articles there are in each state, and who has written them. */
export const figures = Effect.gen(function* () {
  const { read } = yield* Database;
  const states = yield* inState;
  const all = yield* read.$count(articles);
  const counted = yield* Effect.all(Record.map(states, (state) => read.$count(articles, state)));
  const writers = yield* read
    .selectDistinct({ id: admins.id, name: admins.name })
    .from(articleTexts)
    .innerJoin(admins, eq(admins.id, articleTexts.adminId))
    .where(isNull(articleTexts.source))
    .orderBy(admins.name);
  return { all, states: counted, writers } satisfies ArticleFigures;
}).pipe(Effect.withSpan("Articles.figures"));

/** An article with its texts in every language, and how far each of them has come, also with what readers do not see yet. */
export const view = Effect.fn("Articles.view")(function* (id: ArticleId) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { drafts, texts, ...found } = yield* asked(
    read.query.articles.findFirst({
      where: { id },
      columns: { searchable: false },
      with: {
        texts: { with: { admin: { columns: { name: true } } } },
        drafts: { with: { admin: { columns: { name: true } } } },
      },
    }),
  );
  const original = originalOf(found, texts, settings.language);
  const written = Array.reduce(
    drafts,
    Struct.pick(found, ["body", "title"]),
    ({ body, title }, { language, text }): Texts => ({
      title: { ...title, [language]: text.title },
      body: { ...body, [language]: text.body },
    }),
  );
  const having = languagesOf(written);
  const translations = Array.map(Language.literals, (language): ArticleTranslation => {
    const draft = Array.findFirst(drafts, (one) => one.language === language);
    const last = Option.orElse(
      Option.map(draft, ({ text, ...one }) => ({ ...one, source: text.source })),
      () => Array.findFirst(texts, (one) => one.language === language),
    );
    const source = Option.getOrNull(Option.flatMapNullishOr(last, Struct.get("source")));
    const from = source?.language ?? original;
    // Without a text in that language any more there is nothing to compare with.
    const now = Array.contains(having, from) ? sourceIn(written, from) : null;
    const { all, current, state } = progressOf(
      source ?? sourceIn(written, original),
      now ?? source ?? sourceIn(written, from),
    );
    const has = Array.contains(having, language);
    return {
      language,
      state: language === original ? "original" : has ? state : "missing",
      paragraphs: { current: has ? current : 0, all },
      source,
      written: Option.getOrNull(
        Option.map(last, ({ admin, changedAt }) => ({ admin: admin?.name ?? null, changedAt })),
      ),
      draft: Option.getOrNull(Option.map(draft, ({ text }) => Struct.pick(text, ["body", "title"]))),
    };
  });
  return {
    ...found,
    state: (yield* publicationOf)(found),
    translations,
    whileOutdated: settings.outdatedArticles,
  } satisfies ArticleRecord;
});
