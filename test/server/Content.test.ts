import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Predicate, Schema, Struct } from "effect";

import {
  type AnnouncementInput,
  type ArticleEntry,
  type ArticleInput,
  ArticleView,
  type CategoryInput,
  type HelpFilter,
  type NetworkIssueInput,
  NetworkIssueView,
  Section,
} from "#domain/Content";
import type { ArticleId, CategoryId, CustomerId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { Tag } from "#domain/Text";
import type { Found, Translated } from "#domain/Translated";
import * as Content from "#server/Content";
import { Database } from "#server/database/Database";
import { inquiry, known, operation } from "#server/Operation";
import type { Reader } from "#server/Readers";

import { answerOf, as } from "../support/desk.ts";
import * as World from "../support/world.ts";

const category = (name: string, values: Partial<CategoryInput> = {}): CategoryInput => ({
  parentId: null,
  name: { en: name },
  readers: "everyone",
  position: 0,
  ...values,
});

const addCategory = (name: string, values?: Partial<CategoryInput>) =>
  operation(Content.addCategory(category(name, values)));

const move = (id: CategoryId, parentId: CategoryId) =>
  answerOf(operation(Content.editCategory(id, category("Moved", { parentId }))));

const addArticle = (categoryId: CategoryId, title: Translated, values: Partial<ArticleInput> = {}) =>
  operation(
    Content.addArticle({
      categoryId,
      title,
      body: { en: "Text" },
      readers: "everyone",
      position: 0,
      tags: [],
      ...values,
    }),
  );

const textOf = ({ text }: Found) => text;

const from = (ip: string) => as({ _tag: "Guest", ip });

/** Whoever is not signed in, or is signed in to an account. */
const stranger = (language: Language = "en"): Reader => ({ language, customer: null });
const customer = (id: CustomerId): Reader => ({ language: "en", customer: { id, seesServices: true } });

const titlesOf = Array.map(({ title }: ArticleEntry) => title.text);
const found = (filter: HelpFilter, reader = stranger()) =>
  Effect.map(inquiry(Content.search(filter, reader)), ({ articles }) => titlesOf(articles));
const search = (wanted: string) => found({ search: wanted });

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
    search: found({ search: "router" }, reader),
    tag: found({ tag: Tag.make("router") }, reader),
    tags: inquiry(Content.tags(reader)),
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
        tag: ["Router six"],
        tags: [{ tag: Tag.make("router"), articles: 1 }],
      });
      const seen = yield* ways(signedIn);
      assert.deepStrictEqual(seen.outline, [{ Inside: ["Router four"] }, { Open: ["Router five", "Router six"] }]);
      assert.sameMembers([...seen.search], all);
      assert.sameMembers([...seen.tag], all);
      assert.deepStrictEqual(seen.tags, [{ tag: Tag.make("router"), articles: 3 }]);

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
      yield* operation(Content.setCounts(often, { views: 40, useful: 3, useless: 1 }));
      yield* operation(Content.setCounts(seldom, { views: 4, useful: 0, useless: 0 }));
      const { related } = yield* inquiry(Content.article(own, stranger()));
      assert.deepStrictEqual(titlesOf(related), ["Both", "One, read often", "One, read seldom"]);
      assert.deepStrictEqual((yield* inquiry(Content.article(often, stranger()))).votes, { all: 4, useful: 3 });
      assert.deepStrictEqual(
        Array.map(yield* inquiry(Content.tags(stranger())), ({ articles, tag }) => [tag, articles]),
        [
          [mail, 4],
          [dns, 3],
          [spam, 2],
        ],
      );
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

  test.effect("tells visitors of trouble, but not which server has it", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const server = yield* Database.use(({ read }) => known(read.query.servers.findFirst()));
      const issue: NetworkIssueInput = {
        title: { en: "Outage" },
        body: { en: "We work on it." },
        kind: "outage",
        serverId: server.id,
        priority: "high",
        status: "investigating",
        startsAt: now,
        endsAt: null,
      };
      const id = yield* operation(Content.addNetworkIssue(issue));
      const later = { title: { en: "Maintenance" }, startsAt: DateTime.add(now, { days: 3 }) };
      yield* operation(Content.addNetworkIssue({ ...issue, ...later }));
      yield* operation(Content.editNetworkIssue(id, { ...issue, status: "resolved", endsAt: now }));
      const { entries } = yield* inquiry(Content.networkIssueList("en"));
      assert.deepStrictEqual(
        Array.map(entries, ({ status, title }) => [title.text, status]),
        [
          ["Maintenance", "investigating"],
          ["Outage", "resolved"],
        ],
      );
      yield* Effect.forEach(entries, (entry) => {
        assert.notProperty(entry, "serverId");
        return Schema.encodeEffect(NetworkIssueView)(entry);
      });
    }),
  );
});
