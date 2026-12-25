/** The help as staff write it: what readers see of it, how translations fall behind, and the sections around it. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Schema } from "effect";

import type { ArticleTextInput } from "#domain/ArticleTexts";
import {
  type ArticleFilter,
  type ArticleInput,
  ArticleRecord,
  CategoryRecord,
  StaffArticleEntry,
} from "#domain/Content";
import type { ArticleId, CategoryId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { Tag } from "#domain/Text";
import type { Readers } from "#domain/Vocabulary";
import * as Articles from "#server/Articles";
import * as Categories from "#server/Categories";
import * as Content from "#server/Content";
import * as Downloads from "#server/Downloads";
import { inquiry, operation } from "#server/Operation";

import { addAdmin, answerOf, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const addSection = (name: string, parentId: CategoryId | null = null, readers: Readers = "everyone") =>
  operation(Categories.add({ parentId, name: { en: name }, readers, position: 0 }));

const steps = "Sign in.\n\nEnter our name servers.\n\nWait a day.";
const schritte = "Melden Sie sich an.\n\nTragen Sie unsere Nameserver ein.\n\nWarten Sie einen Tag.";

const newArticle = (categoryId: CategoryId, values: Partial<ArticleInput> = {}): ArticleInput => ({
  categoryId,
  title: { en: "Point a domain" },
  body: { en: steps },
  readers: "everyone",
  position: 0,
  tags: [],
  publishedAt: null,
  ...values,
});

const addArticle = (categoryId: CategoryId, values?: Partial<ArticleInput>) =>
  operation(Articles.add(newArticle(categoryId, values)));

const write = (id: ArticleId, language: Language, input: ArticleTextInput) =>
  operation(Articles.write(id, language, input));

const viewed = (id: ArticleId) => inquiry(Articles.view(id));

/** How far an article has come in a language, and whether something of it waits. */
const stateOf = (id: ArticleId, language: Language) =>
  Effect.map(viewed(id), ({ translations }) =>
    Array.map(
      Array.filter(translations, (one) => one.language === language),
      ({ draft, paragraphs: { all, current }, state }) => [state, current, all, draft !== null],
    ),
  );

/** What a visitor reads, or why there is nothing to read. */
const readIn = (id: ArticleId, language: Language) =>
  inquiry(Content.article(id, { language, customer: null })).pipe(
    Effect.map(({ body, title }) => [title.text, body.text]),
    Effect.catchTag("NotFound", () => Effect.succeed("NotFound")),
  );

const titlesBy = (filter: ArticleFilter) =>
  Effect.map(inquiry(Articles.list(filter)), ({ entries }) => Array.map(entries, ({ title }) => title.en));

/** What visitors find about domains. */
const found = Effect.map(inquiry(Content.search("domain", { language: "en", customer: null })), ({ articles }) =>
  Array.map(articles, ({ title }) => title.text),
);

layer(World.layer, { buildPerTest: true })("The articles of the help", (test) => {
  test.effect("are written as drafts, and read once they are published", () =>
    Effect.gen(function* () {
      const id = yield* addArticle(yield* addSection("Domains"));
      assert.strictEqual(yield* readIn(id, "en"), "NotFound");
      // What nobody reads yet is changed at once.
      yield* write(id, "en", { title: "Point your domain", body: "Sign in.\n\n\n\nWait.\n" });
      assert.deepStrictEqual(yield* stateOf(id, "en"), [["original", 2, 2, false]]);
      yield* operation(Articles.publish(id));
      assert.deepStrictEqual(yield* readIn(id, "en"), ["Point your domain", "Sign in.\n\nWait."]);

      // From then on it waits, until somebody publishes it or takes it back.
      yield* write(id, "en", { title: "Another title", body: "Another text." });
      assert.deepStrictEqual(yield* readIn(id, "en"), ["Point your domain", "Sign in.\n\nWait."]);
      assert.deepStrictEqual(yield* stateOf(id, "en"), [["original", 1, 1, true]]);
      yield* operation(Articles.undo(id, "en"));
      assert.strictEqual(yield* answerOf(operation(Articles.undo(id, "en"))), "NotFound");
      yield* operation(Articles.publish(id));
      assert.deepStrictEqual(yield* readIn(id, "en"), ["Point your domain", "Sign in.\n\nWait."]);
      yield* write(id, "en", { title: "Another title", body: "Another text." });
      yield* operation(Articles.publish(id));
      assert.deepStrictEqual(yield* readIn(id, "en"), ["Another title", "Another text."]);
      assert.deepStrictEqual(yield* stateOf(id, "en"), [["original", 1, 1, false]]);
    }),
  );

  test.effect("are read from the moment on that was planned, and not found before", () =>
    Effect.gen(function* () {
      const section = yield* addSection("Domains");
      const now = yield* DateTime.now;
      const id = yield* addArticle(section, { publishedAt: DateTime.add(now, { days: 1 }), tags: [Tag.make("dns")] });
      assert.strictEqual(yield* readIn(id, "en"), "NotFound");
      assert.deepStrictEqual(yield* found, []);
      assert.deepStrictEqual(yield* titlesBy({ state: "planned" }), ["Point a domain"]);
      // It is not read yet, so what is written of it needs no draft.
      yield* write(id, "en", { title: "Point your domain", body: steps });
      assert.deepStrictEqual(yield* stateOf(id, "en"), [["original", 3, 3, false]]);

      yield* World.setDay("2025-02-01");
      assert.deepStrictEqual(yield* readIn(id, "en"), ["Point your domain", steps]);
      assert.deepStrictEqual(yield* found, ["Point your domain"]);
      assert.deepStrictEqual(yield* titlesBy({ state: "planned" }), []);
      assert.deepStrictEqual(yield* titlesBy({ state: "published" }), ["Point your domain"]);

      // Taken back, it is a draft again.
      const { id: _, translations: __, ...settings } = yield* viewed(id);
      yield* operation(Articles.settle(id, { ...settings, publishedAt: null }));
      assert.deepStrictEqual(yield* titlesBy({ state: "draft" }), ["Point your domain"]);
      assert.strictEqual(yield* readIn(id, "en"), "NotFound");
    }),
  );

  test.effect("know which paragraphs of a translation the original says differently by now", () =>
    Effect.gen(function* () {
      const id = yield* addArticle(yield* addSection("Domains"), { publishedAt: DateTime.makeUnsafe(0) });
      assert.deepStrictEqual(yield* stateOf(id, "de"), [["missing", 0, 3, false]]);
      yield* write(id, "de", { title: "Eine Domain umleiten", body: schritte });
      assert.deepStrictEqual(yield* stateOf(id, "de"), [["current", 3, 3, true]]);
      assert.deepStrictEqual(yield* readIn(id, "de"), ["Point a domain", steps]);
      yield* operation(Articles.publish(id));
      assert.deepStrictEqual(yield* readIn(id, "de"), ["Eine Domain umleiten", schritte]);

      // What waits in the original counts for whoever translates, and not yet for readers.
      const changed = "Sign in.\n\nEnter our two name servers.\n\nWait a day.";
      yield* write(id, "en", { title: "Point a domain", body: changed });
      assert.deepStrictEqual(yield* stateOf(id, "de"), [["outdated", 2, 3, false]]);
      const outdated = titlesBy({ state: "outdated" });
      assert.deepStrictEqual(yield* outdated, []);
      yield* operation(Articles.publish(id));
      assert.deepStrictEqual(yield* outdated, ["Point a domain"]);
      assert.deepStrictEqual(yield* readIn(id, "de"), ["Eine Domain umleiten", schritte]);
      yield* World.setRules({ outdatedArticles: "original" });
      assert.deepStrictEqual(yield* readIn(id, "de"), ["Point a domain", changed]);

      // Whoever translates only a part says what of the original that is.
      const basis = { title: "Point a domain", body: "Sign in.\n\nEnter our two name servers." };
      yield* write(id, "de", {
        title: "Eine Domain umleiten",
        body: "Melden Sie sich an.\n\nTragen Sie unsere beiden Nameserver ein.",
        basis,
      });
      assert.deepStrictEqual(yield* stateOf(id, "de"), [["incomplete", 2, 3, true]]);
      yield* write(id, "de", { title: "Eine Domain umleiten", body: schritte });
      yield* operation(Articles.publish(id));
      assert.deepStrictEqual(yield* stateOf(id, "de"), [["current", 3, 3, false]]);
      assert.deepStrictEqual(yield* outdated, []);
      assert.deepStrictEqual(yield* readIn(id, "de"), ["Eine Domain umleiten", schritte]);
    }),
  );

  test.effect("keep their original, and lose a translation with what waits of it", () =>
    Effect.gen(function* () {
      const id = yield* addArticle(yield* addSection("Domains"), { publishedAt: DateTime.makeUnsafe(0) });
      yield* write(id, "de", { title: "Eine Domain umleiten", body: schritte });
      yield* operation(Articles.publish(id));
      yield* write(id, "de", { title: "Neu", body: "Neu." });
      assert.strictEqual(yield* answerOf(operation(Articles.removeText(id, "en"))), "article_original");
      yield* operation(Articles.removeText(id, "de"));
      assert.deepStrictEqual(yield* stateOf(id, "de"), [["missing", 0, 3, false]]);
      assert.deepStrictEqual(yield* readIn(id, "de"), ["Point a domain", steps]);
      yield* Schema.encodeEffect(ArticleRecord)(yield* viewed(id));
    }),
  );

  test.effect("are found by where they stand, who wrote them, and what they are written in", () =>
    Effect.gen(function* () {
      const [ada, grace] = yield* Effect.all([addAdmin("Ada"), addAdmin("Grace")]);
      const [domains, mail] = yield* Effect.all([addSection("Domains"), addSection("Mail")]);
      const id = yield* addArticle(domains, { publishedAt: DateTime.makeUnsafe(0) }).pipe(asAdmin(ada));
      yield* addArticle(mail, { title: { en: "Read mail" }, readers: "customers" }).pipe(asAdmin(grace));
      // Whoever translates an article has not written it.
      yield* write(id, "de", { title: "Eine Domain umleiten", body: schritte }).pipe(asAdmin(grace));
      yield* operation(Articles.publish(id));
      assert.deepStrictEqual(yield* titlesBy({}), ["Read mail", "Point a domain"]);
      assert.deepStrictEqual(yield* titlesBy({ writer: grace }), ["Read mail"]);
      assert.deepStrictEqual(yield* titlesBy({ categoryId: domains }), ["Point a domain"]);
      assert.deepStrictEqual(yield* titlesBy({ language: "de" }), ["Point a domain"]);
      assert.deepStrictEqual(yield* titlesBy({ readers: "customers" }), ["Read mail"]);
      assert.deepStrictEqual(yield* titlesBy({ search: "nameserver" }), ["Point a domain"]);
      const { all, states, writers } = yield* inquiry(Articles.figures);
      assert.deepStrictEqual([all, states], [2, { draft: 1, planned: 0, published: 1, outdated: 0 }]);
      assert.deepStrictEqual(
        Array.map(writers, ({ name }) => name),
        ["Ada", "Grace"],
      );
      const { entries } = yield* inquiry(Articles.list({}));
      yield* Schema.encodeEffect(Schema.Array(StaffArticleEntry))(entries);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The sections of the help", (test) => {
  const names = Effect.map(inquiry(Categories.list), (all) =>
    Array.map(all, ({ articles, files, name, parentId }) => [
      name.en,
      parentId !== null,
      articles.everyone + articles.customers + articles.nobody,
      files.everyone + files.customers + files.nobody,
    ]),
  );

  test.effect("give what is in them to another one before they go", () =>
    Effect.gen(function* () {
      const mail = yield* addSection("Mail");
      const programs = yield* addSection("Programs", mail);
      const other = yield* addSection("Other");
      const id = yield* addArticle(mail);
      yield* operation(
        Downloads.add({
          categoryId: mail,
          title: { en: "Settings" },
          body: {},
          access: { _tag: "Customers" },
          position: 0,
          url: new URL("https://files.example.net/settings"),
        }),
      );
      assert.deepStrictEqual(yield* names, [
        ["Mail", false, 1, 1],
        ["Programs", true, 0, 0],
        ["Other", false, 0, 0],
      ]);
      assert.strictEqual(yield* answerOf(operation(Categories.remove(mail))), "in_use");
      assert.strictEqual(yield* answerOf(operation(Categories.remove(mail, mail))), "in_use");
      assert.strictEqual(yield* answerOf(operation(Categories.remove(mail, programs))), "categories_tree");
      assert.strictEqual((yield* viewed(id)).categoryId, mail);
      yield* operation(Categories.remove(mail, other));
      assert.deepStrictEqual(yield* names, [
        ["Programs", true, 0, 0],
        ["Other", false, 1, 1],
      ]);
      yield* operation(Categories.remove(programs));
      assert.deepStrictEqual(yield* names, [["Other", false, 1, 1]]);
      yield* Schema.encodeEffect(Schema.Array(CategoryRecord))(yield* inquiry(Categories.list));
    }),
  );

  test.effect("stand in the order that somebody has put them into", () =>
    Effect.gen(function* () {
      const ids = yield* Effect.forEach(["A", "B", "C"], (name) => addSection(name));
      yield* operation(Categories.arrange(Array.reverse(ids)));
      assert.deepStrictEqual(
        Array.map(yield* names, ([name]) => name),
        ["C", "B", "A"],
      );
    }),
  );
});
