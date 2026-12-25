import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { AnnouncementInput, NewsSubject, StaffAnnouncementFilter } from "#domain/Content";
import type { AnnouncementId, CustomerId } from "#domain/Ids";
import { PriceChangeOrder } from "#domain/PriceChanges";
import { NewsPlace } from "#domain/Vocabulary";
import * as Announcements from "#server/Announcements";
import * as Network from "#server/Network";
import { inquiry, operation } from "#server/Operation";
import * as PriceChanges from "#server/PriceChanges";
import * as Products from "#server/Products";
import type { Reader } from "#server/Readers";

import { addAdmin, addColleague, answerOf, as, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const input: AnnouncementInput = {
  title: { en: "News" },
  body: { en: "Text" },
  publishedAt: null,
  readers: "everyone",
  places: NewsPlace.literals,
  subject: null,
};

const add = (title: string, values: Partial<AnnouncementInput> = {}) =>
  operation(Announcements.add({ ...input, title: { en: title }, ...values }));

const at = (publishedAt: string) => ({ publishedAt: DateTime.makeUnsafe(publishedAt) });

const visitor: Reader = { language: "en", customer: null };
const customer = (id: CustomerId): Reader => ({ language: "en", customer: { id, seesServices: true } });

/** A visitor reads some news. */
const read = (which: AnnouncementId, ip: string) =>
  answerOf(Announcements.countView(which, visitor).pipe(as({ _tag: "Guest", ip })));

/** The titles that a reader finds. */
const found = (reader = visitor, filter?: Parameters<typeof Announcements.shown>[1]) =>
  Effect.map(inquiry(Announcements.shown(reader, filter)), ({ entries }) =>
    Array.map(entries, ({ title }) => title.text),
  );

/** The titles that staff find. */
const listed = (filter: StaffAnnouncementFilter = {}) =>
  Effect.map(inquiry(Announcements.list(filter)), ({ entries }) => Array.map(entries, ({ title }) => title.en));

const stateOf = (id: AnnouncementId) => Effect.map(inquiry(Announcements.view(id)), ({ state }) => state);

const awaiting = (of: NewsSubject) => ({ subject: { of, isAwaited: true } });

layer(World.layer, { buildPerTest: true })("Announcements", (test) => {
  test.effect("are read when their time has come", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      const id = yield* add("Today", { publishedAt: now });
      yield* add("Yesterday", { publishedAt: DateTime.subtract(now, { days: 1 }) });
      const draft = yield* add("Draft");
      const planned = yield* add("Tomorrow", { publishedAt: DateTime.add(now, { days: 1 }) });
      assert.deepStrictEqual(yield* found(), ["Today", "Yesterday"]);
      assert.strictEqual(yield* answerOf(inquiry(Announcements.page(draft, visitor))), "NotFound");
      assert.strictEqual(yield* answerOf(inquiry(Announcements.page(planned, visitor))), "NotFound");
      assert.deepStrictEqual(yield* found(visitor, { before: id }), ["Yesterday"]);
      yield* World.setDay("2025-01-17");
      assert.deepStrictEqual(yield* found(), ["Tomorrow", "Today", "Yesterday"]);
    }),
  );

  test.effect("are published at once, and drafts again", () =>
    Effect.gen(function* () {
      const id = yield* add("Osaka", at("2030-01-01T00:00:00Z"));
      assert.strictEqual(yield* stateOf(id), "planned");
      yield* operation(Announcements.publish(id));
      assert.deepStrictEqual(yield* found(), ["Osaka"]);
      const before = yield* inquiry(Announcements.view(id));
      yield* World.setDay("2025-01-20");
      // What readers see already keeps the day on which they saw it first.
      yield* operation(Announcements.publish(id));
      assert.deepStrictEqual((yield* inquiry(Announcements.view(id))).publishedAt, before.publishedAt);
      yield* operation(Announcements.withdraw(id));
      assert.strictEqual(yield* stateOf(id), "draft");
      assert.deepStrictEqual(yield* found(), []);
      yield* operation(Announcements.remove(id));
      assert.strictEqual(yield* answerOf(operation(Announcements.publish(id))), "NotFound");
      assert.strictEqual(yield* answerOf(operation(Announcements.withdraw(id))), "NotFound");
    }),
  );

  test.effect("are kept by months, as the clocks of the operator show them", () =>
    Effect.gen(function* () {
      yield* World.setRules({ timeZone: "Asia/Tokyo" });
      yield* add("Old", at("2024-12-31T14:59:00Z"));
      yield* add("New year", at("2024-12-31T15:00:00Z"));
      yield* add("Second", at("2025-01-03T00:00:00Z"));
      yield* add("Later", at("2025-03-03T00:00:00Z"));
      yield* add("Draft");
      yield* add("For customers", { ...at("2025-01-02T00:00:00Z"), readers: "customers" });
      yield* add("In feeds", { ...at("2025-01-02T00:00:00Z"), places: ["feed"] });
      const months = [
        { month: "2025-01", announcements: 2 },
        { month: "2024-12", announcements: 1 },
      ];
      assert.deepStrictEqual(yield* inquiry(Announcements.months(visitor)), months);
      assert.deepStrictEqual(yield* found(visitor, { month: "2025-01" }), ["Second", "New year"]);
      const figures = yield* inquiry(Announcements.figures);
      assert.deepStrictEqual(figures.states, { draft: 1, planned: 1, published: 5 });
      assert.deepStrictEqual(figures.months, [
        { month: "2025-03", announcements: 1 },
        { month: "2025-01", announcements: 4 },
        { month: "2024-12", announcements: 1 },
      ]);
      assert.deepStrictEqual(yield* listed({ month: "2024-12" }), ["Old"]);
    }),
  );

  test.effect("name who has written them, and what came shortly before and after", () =>
    Effect.gen(function* () {
      const ada = yield* addAdmin("Ada");
      const days = ["01", "02", "03", "04", "05", "06", "07"];
      const ids = yield* Effect.forEach(days, (day) => add(day, at(`2025-01-${day}T00:00:00Z`)).pipe(asAdmin(ada)));
      yield* add("Draft");
      yield* World.setDay("2025-01-08");
      const around = (index: number) =>
        Effect.map(
          inquiry(Announcements.page(ids[index] ?? assert.fail("There are not so many."), visitor)),
          ({ author, others }) => [author, ...Array.map(others, ({ title }) => title.text)],
        );
      assert.deepStrictEqual(yield* around(3), ["Ada", "06", "05", "03", "02"]);
      // The latest has only older ones beside it, and the first only newer ones.
      assert.deepStrictEqual(yield* around(6), ["Ada", "06", "05", "04", "03"]);
      assert.deepStrictEqual(yield* around(0), ["Ada", "03", "02"]);
    }),
  );

  test.effect("can be for customers alone, wherever they would be shown", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada");
      const now = yield* DateTime.now;
      const id = yield* add("For customers", { readers: "customers", publishedAt: now });
      yield* add("For all", { publishedAt: now });
      assert.deepStrictEqual(yield* found(), ["For all"]);
      assert.sameMembers(yield* found(customer(ada)), ["For all", "For customers"]);
      assert.deepStrictEqual(yield* found(visitor, { place: "home" }), ["For all"]);
      assert.deepInclude(yield* Effect.flip(inquiry(Announcements.page(id, visitor))), { _tag: "Unauthorized" });
      assert.strictEqual((yield* inquiry(Announcements.page(id, customer(ada)))).title.text, "For customers");
      assert.lengthOf(yield* inquiry(Announcements.listed), 1);
    }),
  );

  test.effect("are shown in the places that were chosen, and read by whoever has the address", () =>
    Effect.gen(function* () {
      const now = yield* DateTime.now;
      yield* add("On the page", { places: ["page"], publishedAt: now });
      const id = yield* add("At home", { places: ["home"], publishedAt: now });
      const hidden = yield* add("Nowhere", { places: [], publishedAt: now });
      assert.deepStrictEqual(yield* found(), ["On the page"]);
      assert.deepStrictEqual(yield* found(visitor, { place: "home" }), ["At home"]);
      assert.deepStrictEqual(yield* found(visitor, { place: "feed" }), []);
      assert.deepStrictEqual(
        Array.map((yield* inquiry(Announcements.page(id, visitor))).others, ({ title }) => title.text),
        ["On the page"],
      );
      assert.strictEqual((yield* inquiry(Announcements.page(hidden, visitor))).title.text, "Nowhere");
    }),
  );

  test.effect("are found by staff, drafts first and page by page", () =>
    Effect.gen(function* () {
      const ada = yield* addAdmin("Ada");
      const now = yield* DateTime.now;
      yield* add("Öffnung", { publishedAt: now, body: { en: "In Osaka", de: "Neu" } }).pipe(asAdmin(ada));
      const planned = yield* add("Later", at("2030-01-01T00:00:00Z"));
      const first = yield* add("First draft");
      const second = yield* add("Second draft");
      assert.deepStrictEqual(yield* listed(), ["Second draft", "First draft", "Later", "Öffnung"]);
      assert.deepStrictEqual(yield* listed({ before: second }), ["First draft", "Later", "Öffnung"]);
      assert.deepStrictEqual(yield* listed({ before: first }), ["Later", "Öffnung"]);
      assert.deepStrictEqual(yield* listed({ before: planned }), ["Öffnung"]);
      assert.deepStrictEqual(yield* listed({ state: "draft" }), ["Second draft", "First draft"]);
      assert.deepStrictEqual(yield* listed({ state: "planned" }), ["Later"]);
      assert.deepStrictEqual(yield* listed({ state: "published" }), ["Öffnung"]);
      assert.deepStrictEqual(yield* listed({ search: "offnung" }), ["Öffnung"]);
      assert.deepStrictEqual(yield* listed({ search: "osaka" }), ["Öffnung"]);
      assert.deepStrictEqual(yield* listed({ language: "de" }), []);
      assert.deepStrictEqual(yield* listed({ writer: ada }), ["Öffnung"]);
      const { writers } = yield* inquiry(Announcements.figures);
      assert.deepStrictEqual(writers, [{ id: ada, name: "Ada" }]);
    }),
  );

  test.effect("count each reader once a day", () =>
    Effect.gen(function* () {
      const id = yield* add("Osaka", { publishedAt: yield* DateTime.now });
      const draft = yield* add("Draft");
      yield* read(id, "192.0.2.1");
      yield* read(id, "192.0.2.1");
      yield* read(id, "192.0.2.2");
      assert.strictEqual(yield* read(draft, "192.0.2.1"), "NotFound");
      assert.strictEqual((yield* inquiry(Announcements.view(id))).views, 2);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("News of something", (test) => {
  test.effect("is published with the first word about a network issue", () =>
    Effect.gen(function* () {
      const startsAt = yield* DateTime.now;
      const issue = yield* operation(
        Network.addIssue({
          title: { en: "Move" },
          kind: "maintenance",
          serverId: null,
          parts: [],
          priority: "low",
          startsAt,
          update: null,
        }),
      );
      const of = { _tag: "NetworkIssue", id: issue } as const;
      const id = yield* add("We move", awaiting(of));
      const plain = yield* add("Not together", { subject: { of, isAwaited: false } });
      const { about } = yield* inquiry(Announcements.view(id));
      assert.deepStrictEqual(about, { of, name: { en: "Move" }, day: World.begin, isOut: false });
      yield* operation(
        Network.tell(issue, {
          status: "investigating",
          body: { en: "Soon" },
          endsAt: null,
          nextAt: null,
          isMailed: false,
        }),
      );
      assert.strictEqual(yield* stateOf(id), "published");
      assert.strictEqual(yield* stateOf(plain), "draft");
      // Nothing would publish what waits for something that is out.
      assert.strictEqual(yield* answerOf(add("Too late", awaiting(of))), "news_subject_out");
      assert.strictEqual(
        yield* answerOf(operation(Announcements.edit(plain, { ...input, ...awaiting(of) }))),
        "news_subject_out",
      );
    }),
  );

  test.effect("is published when a product goes on sale, unless its own time came first", () =>
    Effect.gen(function* () {
      const product = yield* World.addProduct({ prices: { monthly: 1000 }, values: { status: "draft" } });
      const of = { _tag: "Product", id: product } as const;
      const early = yield* add("Early", { ...awaiting(of), ...at("2025-01-01T00:00:00Z") });
      const { publishedAt } = yield* inquiry(Announcements.view(early));
      const id = yield* add("New", { ...awaiting(of), ...at("2030-01-01T00:00:00Z") });
      yield* operation(Products.setStatus(product, "listed"));
      assert.strictEqual(yield* stateOf(id), "published");
      assert.deepStrictEqual((yield* inquiry(Announcements.view(early))).publishedAt, publishedAt);
      // A draft that was made of it stays one, whatever becomes of the product.
      yield* operation(Announcements.withdraw(id));
      yield* operation(Products.setStatus(product, "unlisted"));
      assert.strictEqual(yield* stateOf(id), "draft");
    }),
  );

  test.effect("is published on the day of new prices", () =>
    Effect.gen(function* () {
      const product = yield* World.addProduct({ prices: { monthly: 1000 }, values: { name: { en: "Starter" } } });
      const day = CalendarDate.make("2025-02-01");
      const change = yield* Effect.flatMap(
        Schema.decodeEffect(PriceChangeOrder)({
          change: {
            _tag: "Product",
            productId: product,
            prices: [{ currency: "USD", cycle: "monthly", price: 1200 }],
            reach: "orders",
          },
          count: 0,
          day,
          sparesUnlisted: false,
          sparesPromoted: false,
          notice: null,
        }),
        (order) => operation(PriceChanges.plan(order)),
      );
      const of = { _tag: "PriceChange", id: change } as const;
      const known = { of, name: { en: "Starter" }, day };
      assert.deepInclude(yield* inquiry(Announcements.subjects), { ...known, isOut: false });
      const id = yield* add("New prices", awaiting(of));
      yield* operation(PriceChanges.advance(change));
      assert.strictEqual(yield* stateOf(id), "draft");
      yield* World.setDay(day);
      yield* operation(PriceChanges.advance(change));
      const { about, state } = yield* inquiry(Announcements.view(id));
      assert.strictEqual(state, "published");
      assert.deepStrictEqual(about, { ...known, isOut: true });
    }),
  );

  test.effect("does not name what whoever reads it may not see", () =>
    Effect.gen(function* () {
      const product = yield* World.addProduct({
        prices: { monthly: 1000 },
        values: { name: { en: "Secret plan" }, status: "draft" },
      });
      const of = { _tag: "Product", id: product } as const;
      const id = yield* add("Soon", { subject: { of, isAwaited: false } });
      yield* addAdmin("Ada");
      const writer = yield* addColleague("Writer", ["content", "content.change"]);
      const { about, subject } = yield* inquiry(Announcements.view(id)).pipe(asAdmin(writer));
      assert.deepStrictEqual(about, { of, name: null, day: null, isOut: false });
      assert.deepStrictEqual(subject, { of, isAwaited: false });
      assert.deepStrictEqual(yield* inquiry(Announcements.subjects).pipe(asAdmin(writer)), []);
    }),
  );
});
