import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Predicate, Schema, Struct } from "effect";
import { TestClock } from "effect/testing";

import {
  type AnnouncementInput,
  type ArticleEntry,
  type ArticleInput,
  ArticleView,
  type CategoryInput,
  Section,
} from "#domain/Content";
import { type DownloadInput, pathOf } from "#domain/Downloads";
import type { ArticleId, CategoryId, CustomerId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { Tag } from "#domain/Text";
import type { Found, Translated } from "#domain/Translated";
import * as Articles from "#server/Articles";
import * as Categories from "#server/Categories";
import * as Content from "#server/Content";
import { Database } from "#server/database/Database";
import * as Downloads from "#server/Downloads";
import { inquiry, known, operation } from "#server/Operation";
import type { Reader } from "#server/Readers";

import { addAdmin, answerOf, as, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const category = (name: string, values: Partial<CategoryInput> = {}): CategoryInput => ({
  parentId: null,
  name: { en: name },
  readers: "everyone",
  position: 0,
  ...values,
});

const addCategory = (name: string, values?: Partial<CategoryInput>) =>
  operation(Categories.add(category(name, values)));

const move = (id: CategoryId, parentId: CategoryId) =>
  answerOf(operation(Categories.edit(id, category("Moved", { parentId }))));

const addArticle = (categoryId: CategoryId, title: Translated, values: Partial<ArticleInput> = {}) =>
  operation(
    Articles.add({
      categoryId,
      title,
      body: { en: "Text" },
      readers: "everyone",
      position: 0,
      tags: [],
      publishedAt: DateTime.makeUnsafe(0),
      ...values,
    }),
  );

const textOf = ({ text }: Found) => text;

const from = (ip: string) => as({ _tag: "Guest", ip });

/** Whoever is not signed in, or is signed in to an account. */
const stranger = (language: Language = "en"): Reader => ({ language, customer: null });
const customer = (id: CustomerId): Reader => ({ language: "en", customer: { id, seesServices: true } });

const titlesOf = Array.map(({ title }: ArticleEntry) => title.text);
const search = (wanted: string, reader = stranger()) =>
  Effect.map(inquiry(Content.search(wanted, reader)), ({ articles }) => titlesOf(articles));

const miss = (wanted: string, ip: string, language?: Language) =>
  Content.missed(wanted, stranger(language)).pipe(from(ip));

/** What becomes of a wish to read something. */
const askedFor = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error) => (Predicate.hasProperty(error, "_tag") ? error._tag : "another error"),
    onSuccess: () => "done",
  });

const look = (reader: Reader) => (id: ArticleId) => askedFor(inquiry(Content.article(id, reader)));
const count = (reader: Reader) => (id: ArticleId) => askedFor(Content.countView(id, reader).pipe(from(id)));
const leaf = (id: CategoryId, reader: Reader) => askedFor(inquiry(Content.section(id, reader)));

/** All ways in which somebody comes across articles about routers. */
const ways = (reader: Reader) =>
  Effect.all({
    outline: Effect.map(inquiry(Content.knowledgeBase(reader)), outline),
    search: search("router", reader),
  });

interface Outline {
  readonly [name: string]: ReadonlyArray<Outline | string>;
}

/** The knowledge base by its names. */
const outline = (sections: ReadonlyArray<Section>): ReadonlyArray<Outline> =>
  Array.map(sections, ({ articles, name, sections: within }) => ({
    [name.text]: [...Array.map(articles, ({ title }) => title.text), ...outline(within)],
  }));

const counted = (id: ArticleId) =>
  Effect.map(
    Database.use(({ read }) => known(read.query.articles.findFirst({ where: { id } }))),
    Struct.pick(["useful", "useless", "views"]),
  );

const publish = (title: string, at: string, published = true) =>
  operation(
    Content.addAnnouncement({
      title: { en: title },
      body: { en: "Text" },
      published,
      publishedAt: DateTime.makeUnsafe(at),
    }),
  );

layer(World.layer, { buildPerTest: true })("Content", (test) => {
  test.effect("shows announcements when their time has come", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const announce = (title: string, values: Partial<AnnouncementInput> = {}) =>
        operation(
          Content.addAnnouncement({
            title: { de: title },
            body: { de: "Text" },
            published: true,
            publishedAt: now,
            ...values,
          }),
        );
      const id = yield* announce("Heute");
      yield* announce("Gestern", { publishedAt: DateTime.subtract(now, { days: 1 }) });
      const draft = yield* announce("Entwurf", { published: false });
      const planned = yield* announce("Morgen", { publishedAt: DateTime.add(now, { days: 1 }) });
      const titles = Effect.map(inquiry(Content.announcementList("ja")), ({ entries }) =>
        Array.map(entries, ({ title }) => textOf(title)),
      );
      assert.deepStrictEqual(yield* titles, ["Heute", "Gestern"]);
      assert.strictEqual(yield* answerOf(inquiry(Content.announcement(draft, "de"))), "NotFound");
      assert.strictEqual(yield* answerOf(inquiry(Content.announcement(planned, "de"))), "NotFound");
      const { entries } = yield* inquiry(Content.announcementList("ja", { before: id }));
      assert.lengthOf(entries, 1);
      yield* World.setDay("2025-01-17");
      assert.deepStrictEqual(yield* titles, ["Morgen", "Heute", "Gestern"]);
      assert.lengthOf((yield* inquiry(Content.announcementRecords())).entries, 4);
    }),
  );

  test.effect("keeps the news by months, as the clocks of the operator show them", () =>
    Effect.gen(function* () {
      yield* World.setRules({ timeZone: "Asia/Tokyo" });
      yield* publish("Old", "2024-12-31T14:59:00Z");
      yield* publish("New year", "2024-12-31T15:00:00Z");
      yield* publish("Second", "2025-01-03T00:00:00Z");
      yield* publish("Draft", "2024-11-03T00:00:00Z", false);
      yield* publish("Later", "2025-03-03T00:00:00Z");
      assert.deepStrictEqual(yield* inquiry(Content.announcementMonths), [
        { month: "2025-01", announcements: 2 },
        { month: "2024-12", announcements: 1 },
      ]);
      const { entries } = yield* inquiry(Content.announcementList("en", { month: "2025-01" }));
      assert.deepStrictEqual(
        Array.map(entries, ({ title }) => title.text),
        ["Second", "New year"],
      );
    }),
  );

  test.effect("names who has written a piece of news, and what came shortly before and after it", () =>
    Effect.gen(function* () {
      const ada = yield* addAdmin("Ada");
      const days = ["01", "02", "03", "04", "05", "06", "07"];
      const ids = yield* Effect.forEach(days, (day) => publish(day, `2025-01-${day}T00:00:00Z`).pipe(asAdmin(ada)));
      yield* publish("Draft", "2025-01-04T00:00:00Z", false);
      yield* World.setDay("2025-01-08");
      const around = (index: number) =>
        Effect.map(
          inquiry(Content.announcement(ids[index] ?? assert.fail("There are not so many."), "en")),
          ({ author, others }) => [author, ...Array.map(others, ({ title }) => title.text)],
        );
      assert.deepStrictEqual(yield* around(3), ["Ada", "06", "05", "03", "02"]);
      // The latest has only older ones beside it, and the first only newer ones.
      assert.deepStrictEqual(yield* around(6), ["Ada", "06", "05", "04", "03"]);
      assert.deepStrictEqual(yield* around(0), ["Ada", "03", "02"]);
    }),
  );

  test.effect("says in which language a text is if there is none in that of the reader", () =>
    Effect.gen(function* () {
      yield* World.setRules({ language: "de" });
      const section = yield* addCategory("Mail", { name: { fr: "Courrier", de: "Mail" } });
      const id = yield* addArticle(section, { en: "Password", de: "Passwort", ja: "パスワード" });
      const readIn = (language: Language) => inquiry(Content.article(id, stranger(language)));
      assert.deepStrictEqual((yield* readIn("ja")).title, { text: "パスワード", language: "ja" });
      const french = yield* readIn("fr");
      assert.deepStrictEqual(french.title, { text: "Passwort", language: "de" });
      assert.deepStrictEqual(french.body, { text: "Text", language: "en" });
      assert.deepStrictEqual(french.path, [{ id: section, name: { text: "Courrier", language: "fr" } }]);
      yield* Schema.encodeEffect(ArticleView)(french);
    }),
  );

  test.effect("sorts the knowledge base by place and then by name", () =>
    Effect.gen(function* () {
      const last = yield* addCategory("Anything else", { position: 9 });
      const mail = yield* addCategory("Mail");
      const domains = yield* addCategory("Domains");
      const webmail = yield* addCategory("Webmail", { parentId: mail });
      yield* addArticle(last, { en: "Contact" });
      yield* addArticle(webmail, { en: "Sign in" });
      yield* addArticle(mail, { en: "Zones" });
      yield* addArticle(mail, { en: "Éclair" });
      yield* addArticle(mail, { en: "Filters" });
      yield* addArticle(mail, { en: "Quick start" }, { position: -1 });
      const sections = yield* inquiry(Content.knowledgeBase(stranger()));
      assert.deepStrictEqual(outline(sections), [
        { Domains: [] },
        { Mail: ["Quick start", "Éclair", "Filters", "Zones", { Webmail: ["Sign in"] }] },
        { "Anything else": ["Contact"] },
      ]);
      yield* Schema.encodeEffect(Schema.Array(Section))(sections);
      assert.isString(domains);
      const { path, section } = yield* inquiry(Content.section(webmail, stranger()));
      assert.deepStrictEqual(outline([section]), [{ Webmail: ["Sign in"] }]);
      assert.deepStrictEqual(path, [{ id: mail, name: { text: "Mail", language: "en" } }]);
    }),
  );

  test.effect("shows nobody more than the sections around it allow, wherever one looks", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const signedIn = customer(customerId);
      const secret = yield* addCategory("Secret", { readers: "nobody" });
      const within = yield* addCategory("Within", { parentId: secret });
      const inside = yield* addCategory("Inside", { readers: "customers" });
      const open = yield* addCategory("Open");
      const tags = [Tag.make("router")];
      const hidden = yield* Effect.all([
        addArticle(secret, { en: "Router one" }, { tags }),
        addArticle(within, { en: "Router two" }, { tags }),
        addArticle(open, { en: "Router three" }, { readers: "nobody", tags }),
      ]);
      const theirs = yield* Effect.all([
        addArticle(inside, { en: "Router four" }, { tags }),
        addArticle(open, { en: "Router five" }, { readers: "customers", tags }),
      ]);
      const everyones = yield* addArticle(open, { en: "Router six" }, { tags });

      const all = ["Router five", "Router four", "Router six"];
      assert.deepStrictEqual(yield* ways(stranger()), {
        outline: [{ Open: ["Router six"] }],
        search: ["Router six"],
      });
      const seen = yield* ways(signedIn);
      assert.deepStrictEqual(seen.outline, [{ Inside: ["Router four"] }, { Open: ["Router five", "Router six"] }]);
      assert.sameMembers([...seen.search], all);

      for (const way of [look, count]) {
        assert.deepStrictEqual(Array.dedupe(yield* Effect.forEach(hidden, way(signedIn))), ["NotFound"]);
        assert.deepStrictEqual(Array.dedupe(yield* Effect.forEach(theirs, way(stranger()))), ["Unauthorized"]);
      }
      assert.deepStrictEqual(yield* Effect.forEach(theirs, look(signedIn)), ["done", "done"]);
      assert.strictEqual(yield* leaf(within, signedIn), "NotFound");
      assert.strictEqual(yield* leaf(inside, stranger()), "Unauthorized");
      assert.strictEqual(yield* leaf(inside, signedIn), "done");

      // Nor does an article lead anybody to others that they do not see.
      const relatedFor = (reader: Reader) =>
        Effect.map(inquiry(Content.article(everyones, reader)), ({ related }) => titlesOf(related));
      assert.deepStrictEqual(yield* relatedFor(stranger()), []);
      assert.sameMembers([...(yield* relatedFor(signedIn))], ["Router five", "Router four"]);
    }),
  );

  test.effect("leads to the articles that share the most tags", () =>
    Effect.gen(function* () {
      const id = yield* addCategory("All");
      const [mail, spam, dns] = [Tag.make("mail"), Tag.make("spam"), Tag.make("dns")];
      const own = yield* addArticle(id, { en: "Own" }, { tags: [mail, spam] });
      yield* addArticle(id, { en: "Unlike" }, { tags: [dns] });
      const seldom = yield* addArticle(id, { en: "One, read seldom" }, { tags: [mail, dns] });
      const often = yield* addArticle(id, { en: "One, read often" }, { tags: [mail] });
      yield* addArticle(id, { en: "Both" }, { tags: [spam, mail, dns] });
      yield* operation(Articles.setCounts(often, { views: 40, useful: 3, useless: 1 }));
      yield* operation(Articles.setCounts(seldom, { views: 4, useful: 0, useless: 0 }));
      const { related } = yield* inquiry(Content.article(own, stranger()));
      assert.deepStrictEqual(titlesOf(related), ["Both", "One, read often", "One, read seldom"]);
      assert.deepStrictEqual((yield* inquiry(Content.article(often, stranger()))).votes, { useful: 3, useless: 1 });
      // A tag is found as a word is, and what has it stands before what only speaks of it.
      yield* addArticle(id, { en: "Speaks of it" }, { body: { en: "All about spam" } });
      assert.deepStrictEqual(yield* search("spam"), ["Both", "Own", "Speaks of it"]);
    }),
  );

  test.effect("does not let a section be inside itself", () =>
    Effect.gen(function* () {
      const a = yield* addCategory("A");
      const b = yield* addCategory("B", { parentId: a });
      const c = yield* addCategory("C", { parentId: b });
      assert.strictEqual(yield* move(a, a), "categories_tree");
      assert.strictEqual(yield* move(a, c), "categories_tree");
      assert.strictEqual(yield* move(c, a), "done");

      // Two that are moved into each other at the same time.
      const d = yield* addCategory("D");
      const e = yield* addCategory("E");
      const both = yield* Effect.all([move(d, e), move(e, d)], { concurrency: 2 });
      assert.sameMembers(both, ["done", "categories_tree"]);
    }),
  );

  test.effect("finds articles in every language by the words of a question", () =>
    Effect.gen(function* () {
      const id = yield* addCategory("All");
      const reset = {
        en: "Reset your password",
        "zh-Hans": "重置密码",
        ja: "パスワードを変更する方法",
        fr: "Réinitialiser",
      };
      yield* addArticle(id, { en: "Invoices" }, { body: { en: "You need no password to pay.", "zh-Hans": "付款" } });
      yield* addArticle(id, reset);
      const only = ["Reset your password"];
      assert.deepStrictEqual(yield* search("如何重置密码"), only);
      assert.deepStrictEqual(yield* search("パスワードの変更"), only);
      assert.deepStrictEqual(yield* search("ﾊﾟｽﾜｰﾄﾞ"), only);
      assert.deepStrictEqual(yield* search("REINITIALISER"), only);
      assert.deepStrictEqual(yield* search("how can I reset the password?"), only);
      // What is in a title comes first.
      assert.deepStrictEqual(yield* search("password"), [...only, "Invoices"]);
      assert.deepStrictEqual(yield* search("100%"), []);
      assert.deepStrictEqual(yield* search(" ?! "), []);
      assert.deepStrictEqual(yield* search("kangaroo"), []);
    }),
  );

  test.effect("tells staff for a month what people have looked for and not found", () =>
    Effect.gen(function* () {
      const id = yield* addCategory("All");
      yield* addArticle(id, { en: "Invoices" });
      const list = Effect.map(
        inquiry(Content.missedSearchList),
        Array.map(({ language, search: sought, times }) => [sought, language, times]),
      );
      yield* miss("Node.js version", "192.0.2.1");
      yield* miss("  node.js   VERSION ", "192.0.2.2");
      yield* miss("Node.js version", "192.0.2.3", "de");
      // Whoever says so without a reason is not heard.
      yield* miss("invoices", "192.0.2.4");
      yield* miss(" ?! ", "192.0.2.5");
      assert.deepStrictEqual(yield* list, [
        ["node.js version", "en", 2],
        ["node.js version", "de", 1],
      ]);
      yield* TestClock.adjust("31 days");
      yield* miss("backups", "192.0.2.1");
      assert.deepStrictEqual(yield* list, [["backups", "en", 1]]);
    }),
  );

  test.effect("shows the files that an article leads to, as far as its reader may have them", () =>
    Effect.gen(function* () {
      const categoryId = yield* addCategory("All");
      const file = (title: string, access: DownloadInput["access"]) =>
        operation(
          Downloads.add({
            categoryId,
            title: { en: title },
            body: {},
            position: 0,
            access,
            url: new URL("https://example.com/file.zip"),
          }),
        );
      const open = yield* file("Open", { _tag: "Everyone" });
      const theirs = yield* file("Theirs", { _tag: "Customers" });
      const { id: customerId } = yield* World.addCustomer();
      const links = Array.join(
        Array.map([open, theirs], (each) => `[a file](https://customers.example.com${pathOf(each)})`),
        " ",
      );
      const id = yield* addArticle(categoryId, { en: "Tools" }, { body: { en: links } });
      const filesFor = (reader: Reader) =>
        Effect.map(inquiry(Content.article(id, reader)), ({ files }) => Array.map(files, ({ title }) => title.text));
      assert.deepStrictEqual(yield* filesFor(stranger()), ["Open"]);
      assert.deepStrictEqual(yield* filesFor(customer(customerId)), ["Open", "Theirs"]);
    }),
  );

  test.effect("counts each visitor once a day", () =>
    Effect.gen(function* () {
      const id = yield* addArticle(yield* addCategory("All"), { en: "Password" });
      const view = Content.countView(id, stranger());
      yield* view.pipe(from("192.0.2.1"));
      yield* view.pipe(from("192.0.2.1"));
      yield* view.pipe(from("192.0.2.2"));
      const vote = (isUseful: boolean, ip: string) => Content.vote(id, isUseful, stranger()).pipe(from(ip));
      yield* vote(true, "192.0.2.1");
      // Who changes their mind has said it once.
      yield* vote(false, "192.0.2.1");
      yield* vote(false, "192.0.2.2");
      assert.deepStrictEqual(yield* counted(id), { views: 2, useful: 1, useless: 1 });
    }),
  );
});
