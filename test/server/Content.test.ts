import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Schema, Struct } from "effect";

import {
  type AnnouncementInput,
  type ArticleInput,
  ArticleView,
  type CategoryInput,
  type NetworkIssueInput,
  NetworkIssueView,
  Section,
} from "#domain/Content";
import type { ArticleId, CategoryId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Found, Translated } from "#domain/Translated";
import * as Content from "#server/Content";
import { Database } from "#server/database/Database";
import { inquiry, known, operation } from "#server/Operation";

import { answerOf, as } from "../support/desk.ts";
import * as World from "../support/world.ts";

const category = (name: string, values: Partial<CategoryInput> = {}): CategoryInput => ({
  parentId: null,
  name: { en: name },
  hidden: false,
  position: 0,
  ...values,
});

const addCategory = (name: string, values?: Partial<CategoryInput>) =>
  operation(Content.addCategory(category(name, values)));

const move = (id: CategoryId, parentId: CategoryId) =>
  answerOf(operation(Content.editCategory(id, category("Moved", { parentId }))));

const addArticle = (categoryId: CategoryId, title: Translated, values: Partial<ArticleInput> = {}) =>
  operation(Content.addArticle({ categoryId, title, body: { en: "Text" }, hidden: false, ...values }));

const textOf = ({ text }: Found) => text;

const search = (wanted: string, language: Language = "en") =>
  Effect.map(
    inquiry(Content.search(wanted, language)),
    Array.map(({ title }) => title.text),
  );

interface Outline {
  readonly [name: string]: ReadonlyArray<Outline | string>;
}

/** The knowledge base by its names. */
const outline = (sections: ReadonlyArray<Section>): ReadonlyArray<Outline> =>
  Array.map(sections, ({ articles, name, sections: within }) => ({
    [name.text]: [...Array.map(articles, ({ title }) => title.text), ...outline(within)],
  }));

const from = (ip: string) => as({ _tag: "Guest", ip });

const counted = (id: ArticleId) =>
  Effect.map(
    Database.use(({ read }) => known(read.query.articles.findFirst({ where: { id } }))),
    Struct.pick(["useful", "views"]),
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
      const { entries } = yield* inquiry(Content.announcementList("ja", id));
      assert.lengthOf(entries, 1);
      yield* World.setDay("2025-01-17");
      assert.deepStrictEqual(yield* titles, ["Morgen", "Heute", "Gestern"]);
      assert.lengthOf((yield* inquiry(Content.announcementRecords())).entries, 4);
    }),
  );

  test.effect("says in which language a text is if there is none in that of the reader", () =>
    Effect.gen(function* () {
      yield* World.setRules({ language: "de" });
      const section = yield* addCategory("Mail", { name: { fr: "Courrier", de: "Mail" } });
      const id = yield* addArticle(section, { en: "Password", de: "Passwort", ja: "パスワード" });
      const read = (language: Language) => inquiry(Content.article(id, language));
      assert.deepStrictEqual((yield* read("ja")).title, { text: "パスワード", language: "ja" });
      const french = yield* read("fr");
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
      const sections = yield* inquiry(Content.knowledgeBase("en"));
      assert.deepStrictEqual(outline(sections), [
        { Domains: [] },
        { Mail: ["Éclair", "Filters", "Zones", { Webmail: ["Sign in"] }] },
        { "Anything else": ["Contact"] },
      ]);
      yield* Schema.encodeEffect(Schema.Array(Section))(sections);
      assert.isString(domains);
    }),
  );

  test.effect("hides what is in a hidden section, wherever one looks", () =>
    Effect.gen(function* () {
      const secret = yield* addCategory("Secret", { hidden: true });
      const within = yield* addCategory("Within", { parentId: secret });
      const open = yield* addCategory("Open");
      const ids = yield* Effect.all([
        addArticle(secret, { en: "Router one" }),
        addArticle(within, { en: "Router two" }),
        addArticle(open, { en: "Router three" }, { hidden: true }),
      ]);
      yield* addArticle(open, { en: "Router four" });
      assert.deepStrictEqual(outline(yield* inquiry(Content.knowledgeBase("en"))), [{ Open: ["Router four"] }]);
      assert.deepStrictEqual(yield* search("router"), ["Router four"]);
      const read = yield* Effect.forEach(ids, (id) => answerOf(inquiry(Content.article(id, "en"))));
      const counting = yield* Effect.forEach(ids, (id) => answerOf(Content.count(id, "views")));
      assert.deepStrictEqual(Array.dedupe([...read, ...counting]), ["NotFound"]);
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
      yield* Content.count(id, "views").pipe(from("192.0.2.1"));
      yield* Content.count(id, "views").pipe(from("192.0.2.1"));
      yield* Content.count(id, "views").pipe(from("192.0.2.2"));
      yield* Content.count(id, "useful").pipe(from("192.0.2.1"));
      assert.deepStrictEqual(yield* counted(id), { views: 2, useful: 1 });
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
