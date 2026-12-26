import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Order, String, Struct } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { addDays, CalendarDate } from "#domain/CalendarDate";
import type { CampaignInput } from "#domain/Campaigns";
import { anyCustomer, anyService, type CustomerConditions, type ServicesOwned } from "#domain/Conditions";
import type { FollowUpInput, Moment } from "#domain/FollowUps";
import type { CampaignId, CustomerId } from "#domain/Ids";
import { CountryCode, Extension } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import * as Campaigns from "#server/Campaigns";
import { choices } from "#server/Conditions";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as FollowUps from "#server/FollowUps";
import * as Mails from "#server/Mails";
import { inquiry, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const draft = { en: { subject: "News", body: "{{greeting}}\n\nSomething is new." } };

const campaign = (values: Partial<CampaignInput> = {}): CampaignInput => ({
  name: "Spring",
  conditions: anyCustomer,
  draft,
  isMarketing: false,
  portion: 2,
  minutes: 5,
  failureLimit: null,
  ...values,
});

/** How one goes on that rests. */
const goingOn = { portion: 2, minutes: 5, failureLimit: null, again: false };

const having = (values: Partial<ServicesOwned> = {}): CustomerConditions => ({
  ...anyCustomer,
  services: [{ ...anyService, atLeast: 1, atMost: null, ...values }],
});

const address = (country: string) => ({
  country: CountryCode.make(country),
  area: "",
  locality: "Somewhere",
  district: "",
  postcode: "1000",
  sortingCode: "",
  lines: ["1 Main Road"],
});

const reach = (conditions: CustomerConditions, isMarketing = false) =>
  Effect.map(inquiry(Campaigns.reach({ conditions, isMarketing })), Struct.get("customers"));

const change = (id: CustomerId, values: Partial<typeof tables.customers.$inferInsert>) =>
  operation(Writer.use((writer) => writer.update(tables.customers).set(values).where(eq(tables.customers.id, id))));

const progressOf = (id: CampaignId) =>
  Effect.map(inquiry(Campaigns.find(id)), ({ progress, status }) => {
    const { failed, sent, skipped, waiting } = progress;
    return [status, { waiting, sent, failed, skipped }] as const;
  });

/** How a campaign rests, whether it has no beginning any more, why, and how many are waiting. */
const restOf = (id: CampaignId) =>
  Effect.map(inquiry(Campaigns.find(id)), ({ halt, progress, startsAt, status }) => [
    status,
    startsAt === null,
    halt,
    progress.waiting,
  ]);

/** What the staff were told of campaigns that wsctl has stopped. */
const stopped = Effect.map(Post.letters, (letters) =>
  Array.filter(
    Array.map(letters, ({ subject }) => subject),
    String.startsWith("Mailing stopped"),
  ),
);

/** How many customers get a draft, are passed over and were left out, with the languages in which it is read. */
const readershipOf = (id: CampaignId) =>
  Effect.map(inquiry(Campaigns.readership(id)), ({ customers, excluded, languages, skipped }) => [
    customers,
    skipped,
    excluded,
    Array.map(languages, ({ customers: number, language }) => `${language} ${number}`),
  ]);

/** Lets minutes pass, with what they bring. */
const pass = (minutes: number) =>
  Effect.gen(function* () {
    yield* TestClock.adjust(Duration.minutes(minutes));
    yield* Campaigns.advance;
    yield* World.work;
  });

/** Starts a campaign, and lets the time pass in which that can be taken back. */
const begin = (id: CampaignId) => Effect.andThen(operation(Campaigns.start(id, null)), pass(2));

layer(Post.layer, { buildPerTest: true })("Conditions", (test) => {
  test.effect("find customers by what is known of them and by what they have", () =>
    Effect.gen(function* () {
      const group = yield* World.addGroup("Agencies", {});
      const ada = yield* World.addCustomer("Ada", {
        address: address("IN"),
        groupId: group.id,
        createdAt: DateTime.makeUnsafe("2024-12-31T23:30:00Z"),
      });
      const bob = yield* World.addCustomer("Bob", {
        address: address("DE"),
        language: "de",
        marketing: "all",
        createdAt: DateTime.makeUnsafe("2025-01-10T12:00:00Z"),
      });
      yield* World.addCustomer("Cleo", { status: "closed", marketing: "all" });
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      const large = yield* World.addProduct({ prices: { monthly: 5000 } });
      const addon = yield* World.addAddon(small, 100, 0);
      const withAddon = { ...World.cartProduct(small), addons: [{ productId: addon, quantity: 1 }] };
      yield* World.running(ada.id, small, { products: [withAddon] });
      yield* World.running(ada.id, small);
      yield* World.running(bob.id, large);

      assert.strictEqual(yield* reach(anyCustomer), 2);
      assert.strictEqual(yield* reach(anyCustomer, true), 1);
      assert.strictEqual(yield* reach({ ...anyCustomer, statuses: ["closed"] }), 0);
      assert.strictEqual(yield* reach({ ...anyCustomer, groups: [group.id] }), 1);
      assert.strictEqual(yield* reach({ ...anyCustomer, countries: [CountryCode.make("DE")] }), 1);
      assert.strictEqual(yield* reach({ ...anyCustomer, languages: ["de", "fr"] }), 1);
      // The day is one of the operator's, for whom a new year has begun already.
      yield* World.setRules({ timeZone: "Asia/Tokyo" });
      const newYear = CalendarDate.make("2025-01-01");
      assert.strictEqual(yield* reach({ ...anyCustomer, registeredFrom: newYear, registeredUntil: newYear }), 1);
      assert.strictEqual(yield* reach({ ...anyCustomer, registeredUntil: addDays(newYear, -1) }), 0);

      assert.strictEqual(yield* reach(having({ products: [small] })), 1);
      assert.strictEqual(yield* reach(having({ products: [small, large] })), 2);
      assert.strictEqual(yield* reach(having({ products: [small], atLeast: 2 })), 1);
      assert.strictEqual(yield* reach(having({ products: [small], atLeast: 3 })), 0);
      assert.strictEqual(yield* reach(having({ products: [small], atMost: 1 })), 0);
      // Those who have none.
      assert.strictEqual(yield* reach(having({ products: [small], atLeast: 0, atMost: 0 })), 1);
      assert.strictEqual(yield* reach(having({ addons: [addon] })), 1);
      assert.strictEqual(yield* reach(having({ products: [large], addons: [addon] })), 0);
      assert.strictEqual(yield* reach(having({ statuses: ["terminated"] })), 0);
      assert.strictEqual(yield* reach(having({ cycles: ["monthly"], statuses: ["active"] })), 2);
      const domains = [{ extensions: [Extension.make(".com")], statuses: [], atLeast: 0, atMost: 0 }];
      assert.strictEqual(yield* reach({ ...anyCustomer, domains }), 2);
    }),
  );

  test.effect("offer servers only to those who may see services", () =>
    Effect.gen(function* () {
      const root = yield* Desk.addAdmin("Root");
      const limited = yield* Desk.addAdmin("Limited");
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.roles)
            .set({ permissions: ["customers"] })
            .where(eq(tables.roles.name, "Limited")),
        ),
      );
      assert.lengthOf((yield* inquiry(choices).pipe(Desk.asAdmin(root))).servers, 1);
      assert.isEmpty((yield* inquiry(choices).pipe(Desk.asAdmin(limited))).servers);
    }),
  );

  test.effect("keep what they name from being deleted until it is over", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const group = yield* World.addGroup("Agencies", {});
      const addon = yield* World.addAddon(yield* World.addProduct({ prices: { monthly: 1000 } }), 100, 0);
      const conditions = { ...having({ addons: [addon] }), groups: [group.id] };
      const id = yield* operation(Campaigns.add(campaign({ conditions })));
      const remove = operation(sql`delete from customer_groups where id = ${group.id}`);
      const removeAddon = operation(sql`delete from products where id = ${addon}`);
      World.isWith(yield* Effect.flip(remove), { rule: "in_use" });
      World.isWith(yield* Effect.flip(removeAddon), { rule: "in_use" });
      yield* begin(id);
      yield* remove;
      yield* removeAddon;
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("Campaigns", (test) => {
  test.effect("go out in portions, rest and go on", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(Array.range(1, 5), (number) => World.addCustomer(`Customer ${number}`));
      const id = yield* operation(Campaigns.add(campaign()));
      assert.deepStrictEqual(yield* progressOf(id), ["draft", { waiting: 0, sent: 0, failed: 0, skipped: 0 }]);
      yield* begin(id);
      assert.deepStrictEqual(yield* progressOf(id), ["sending", { waiting: 3, sent: 2, failed: 0, skipped: 0 }]);
      // Who comes later was not meant.
      yield* World.addCustomer("Late");
      yield* pass(4);
      assert.deepStrictEqual(yield* progressOf(id), ["sending", { waiting: 3, sent: 2, failed: 0, skipped: 0 }]);
      yield* operation(Campaigns.step(id, "pause"));
      yield* pass(10);
      assert.deepStrictEqual(yield* progressOf(id), ["paused", { waiting: 3, sent: 2, failed: 0, skipped: 0 }]);
      yield* operation(Campaigns.resume(id, goingOn));
      yield* pass(0);
      assert.deepStrictEqual(yield* progressOf(id), ["sending", { waiting: 1, sent: 4, failed: 0, skipped: 0 }]);
      yield* pass(5);
      assert.deepStrictEqual(yield* progressOf(id), ["sent", { waiting: 0, sent: 5, failed: 0, skipped: 0 }]);
      yield* pass(60);
      assert.lengthOf(yield* Post.letters, 5);
      World.isWith(yield* Effect.flip(operation(Campaigns.edit(id, campaign()))), { rule: "campaign_not_in_state" });
      World.isWith(yield* Effect.flip(operation(Campaigns.step(id, "pause"))), { rule: "campaign_not_in_state" });

      const again = yield* operation(Campaigns.copy(id));
      assert.deepStrictEqual(yield* progressOf(again), ["draft", { waiting: 0, sent: 0, failed: 0, skipped: 0 }]);
    }),
  );

  test.effect("go out once, however many processes look at the same time", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(Array.range(1, 6), (number) => World.addCustomer(`Customer ${number}`));
      const id = yield* operation(Campaigns.add(campaign({ portion: 3 })));
      const now = yield* DateTime.now;
      yield* operation(Campaigns.start(id, DateTime.addDuration(now, Duration.minutes(3))));
      yield* TestClock.adjust(Duration.minutes(3));
      yield* Effect.all(Array.replicate(Campaigns.advance, 4), { concurrency: "unbounded", discard: true });
      yield* World.work;
      assert.deepStrictEqual(yield* progressOf(id), ["sending", { waiting: 3, sent: 3, failed: 0, skipped: 0 }]);
      yield* TestClock.adjust(Duration.minutes(5));
      yield* Effect.all(Array.replicate(Campaigns.advance, 4), { concurrency: "unbounded", discard: true });
      yield* World.work;
      assert.deepStrictEqual(yield* progressOf(id), ["sent", { waiting: 0, sent: 6, failed: 0, skipped: 0 }]);
      assert.lengthOf(yield* Post.letters, 6);
    }),
  );

  test.effect("can be taken back for two minutes, also if they were to begin before", () =>
    Effect.gen(function* () {
      yield* World.addCustomer("Ada");
      const id = yield* operation(Campaigns.add(campaign()));
      const now = yield* DateTime.now;
      for (const at of [null, now, DateTime.addDuration(now, Duration.minutes(1))]) {
        yield* operation(Campaigns.start(id, at));
        const { startsAt } = yield* inquiry(Campaigns.find(id));
        assert.deepStrictEqual(startsAt, DateTime.addDuration(now, Duration.minutes(2)));
        yield* operation(Campaigns.step(id, "withdraw"));
      }
      yield* pass(3);
      assert.deepStrictEqual(yield* Post.letters, []);
      yield* operation(Campaigns.start(id, null));
      World.isWith(yield* Effect.flip(operation(Campaigns.edit(id, campaign()))), { rule: "campaign_not_in_state" });
      yield* pass(2);
      assert.lengthOf(yield* Post.letters, 1);
    }),
  );

  test.effect(
    "say whom they are for before they begin, whom they pass over and why, and leave out whom staff name",
    () =>
      Effect.gen(function* () {
        const ada = yield* World.addCustomer("Ada", { marketing: "all", language: "de" });
        const bob = yield* World.addCustomer("Bob", { marketing: "all" });
        const cleo = yield* World.addCustomer("Cleo", { marketing: "all" });
        const dora = yield* World.addCustomer("Dora");
        yield* World.addCustomer("Emil", { marketing: "all", status: "closed" });
        const admin = yield* Desk.addAdmin("Grace");
        const id = yield* operation(Campaigns.add(campaign({ isMarketing: true }))).pipe(Desk.asAdmin(admin));

        // The last mail to somebody came back, until another one arrives there.
        const isReturned = (returned: string | null) =>
          operation(
            Writer.use((writer) =>
              writer.insert(tables.emailLogs).values({
                customerId: bob.id,
                isOwn: true,
                mailId: Post.mailOf(returned === null ? 2 : 1),
                message: "Custom",
                kind: "general",
                names: [],
                recipient: bob.email,
                language: "en",
                subject: "News",
                body: "",
                sentAt: DateTime.makeUnsafe("2025-01-15T12:00:00Z"),
                returned,
              }),
            ),
          );
        yield* isReturned("No such mailbox");
        const readersOf = (kind: "excluded" | "readers" | "skipped", search?: string) =>
          Effect.map(
            inquiry(Campaigns.readers(id, { kind, ...(search === undefined ? {} : { search }) })),
            ({ entries }) => Array.map(entries, ({ name, skipped }) => [name, skipped]),
          );
        assert.deepStrictEqual(yield* readershipOf(id), [2, 2, 0, ["de 1", "en 1"]]);
        assert.deepStrictEqual(yield* readersOf("skipped"), [
          ["Dora", "news"],
          ["Bob", "returned"],
        ]);
        assert.deepStrictEqual(yield* readersOf("readers", cleo.email), [["Cleo", null]]);
        const reached = yield* inquiry(Campaigns.reach({ conditions: anyCustomer, isMarketing: true }));
        assert.deepStrictEqual(reached, { customers: 2, skipped: 2 });

        yield* isReturned(null);
        yield* operation(Campaigns.exclude(id, ada.id, true));
        yield* operation(Campaigns.exclude(id, ada.id, true));
        yield* operation(Campaigns.exclude(id, dora.id, true));
        assert.deepStrictEqual(yield* readershipOf(id), [2, 0, 2, ["en 2"]]);
        yield* operation(Campaigns.exclude(id, dora.id, false));
        assert.deepStrictEqual(yield* readersOf("excluded"), [["Ada", null]]);

        yield* begin(id);
        assert.deepStrictEqual(yield* Post.addressesWritten, [bob.email, cleo.email]);
        World.isWith(yield* Effect.flip(operation(Campaigns.exclude(id, bob.id, true))), {
          rule: "campaign_not_in_state",
        });
        const { entries } = yield* inquiry(Campaigns.list({ stage: "over", search: "something is new" }));
        assert.deepStrictEqual(
          Array.map(entries, ({ by, failed, handled, recipients }) => [by, recipients, handled, failed]),
          [["Grace", 2, 2, 0]],
        );
        assert.deepStrictEqual((yield* inquiry(Campaigns.list({ stage: "ongoing" }))).entries, []);
      }),
  );

  test.effect("say which mails went out together, and go on faster or slower than before", () =>
    Effect.gen(function* () {
      const customers = yield* Effect.forEach(Array.range(1, 7), (number) => World.addCustomer(`Customer ${number}`));
      yield* Effect.forEach(Array.take(customers, 1), ({ email }) => Post.answer(email, "Refused"));
      const id = yield* operation(Campaigns.add(campaign()));
      yield* begin(id);
      yield* operation(Campaigns.step(id, "pause"));
      yield* Effect.forEach(Array.take(customers, 1), ({ email }) => Post.answer(email));
      const portionsOf = Effect.map(inquiry(Campaigns.find(id)), ({ portions }) =>
        Array.map(portions, ({ failed, mails, number }) => [number, mails, failed]),
      );
      assert.deepStrictEqual(yield* portionsOf, [[1, 2, 1]]);
      yield* operation(Campaigns.resume(id, { portion: 4, minutes: 10, failureLimit: null, again: true }));
      yield* pass(0);
      assert.deepStrictEqual(yield* portionsOf, [
        [1, 2, 0],
        [2, 4, 0],
      ]);
      const { nextAt } = yield* inquiry(Campaigns.find(id));
      assert.deepStrictEqual(nextAt, DateTime.addDuration(yield* DateTime.now, Duration.minutes(10)));
      const { entries } = yield* inquiry(Campaigns.receipts(id, {}));
      assert.deepStrictEqual(
        Array.map(entries, ({ language, portion, state }) => `${language} ${portion} ${state}`),
        ["en null waiting", ...Array.replicate("en 2 sent", 4), ...Array.replicate("en 1 sent", 2)],
      );
    }),
  );

  test.effect("begin when it is time, and end early", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(Array.range(1, 3), (number) => World.addCustomer(`Customer ${number}`));
      const id = yield* operation(Campaigns.add(campaign()));
      const now = yield* DateTime.now;
      const later = DateTime.addDuration(now, Duration.hours(1));
      yield* operation(Campaigns.start(id, later));
      yield* pass(59);
      assert.strictEqual((yield* progressOf(id))[0], "scheduled");
      yield* operation(Campaigns.step(id, "withdraw"));
      yield* pass(2);
      assert.strictEqual((yield* progressOf(id))[0], "draft");
      yield* operation(Campaigns.start(id, later));
      yield* pass(2);
      yield* operation(Campaigns.step(id, "cancel"));
      yield* pass(60);
      assert.deepStrictEqual(yield* progressOf(id), ["cancelled", { waiting: 1, sent: 2, failed: 0, skipped: 0 }]);
    }),
  );

  test.effect("pause when too many mails do not arrive, and count anew once they go on", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Grace", [], { notices: { failures: "now" } });
      const customers = yield* Effect.forEach(Array.range(1, 36), (number) => World.addCustomer(`Customer ${number}`));
      yield* Effect.forEach(Array.take(customers, 3), ({ email }) => Post.answer(email, "Refused"));
      const id = yield* operation(Campaigns.add(campaign({ portion: 12, failureLimit: 25 })));
      yield* begin(id);
      yield* pass(5);
      const { halt, progress, status } = yield* inquiry(Campaigns.find(id));
      assert.deepStrictEqual(halt, { _tag: "Failures", failed: 3, of: 12, detail: "Not now." });
      assert.deepStrictEqual([status, progress.waiting], ["paused", 24]);
      yield* World.work;
      assert.deepStrictEqual(yield* stopped, ["Mailing stopped: Spring"]);

      yield* operation(Campaigns.resume(id, { ...goingOn, portion: 12, failureLimit: 25 }));
      assert.isNull((yield* inquiry(Campaigns.find(id))).halt);
      yield* pass(0);
      yield* pass(5);
      assert.deepStrictEqual(yield* progressOf(id), ["sent", { waiting: 0, sent: 33, failed: 3, skipped: 0 }]);
    }),
  );

  test.effect("rest and say why if they cannot go on, and are drafts again if they could not begin", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* Desk.addAdmin("Grace", [], { notices: { failures: "now" } });
      yield* Effect.forEach(Array.range(1, 4), (number) => World.addCustomer(`Customer ${number}`));
      const begun = yield* operation(Campaigns.add(campaign()));
      const planned = yield* operation(Campaigns.add(campaign({ name: "Summer" })));
      yield* begin(begun);
      const soon = DateTime.addDuration(yield* DateTime.now, Duration.minutes(5));
      yield* operation(Campaigns.start(planned, soon));
      yield* sql`alter table campaign_recipients add constraint broken check (ordered_at is null) not valid`;
      yield* pass(5);
      const halt = { _tag: "Trouble", trouble: { _tag: "Fault" } } as const;
      assert.deepStrictEqual(yield* restOf(begun), ["paused", false, halt, 2]);
      assert.deepStrictEqual(yield* restOf(planned), ["draft", true, halt, 0]);
      yield* World.work;
      assert.deepStrictEqual(Array.sort(yield* stopped, Order.String), [
        "Mailing stopped: Spring",
        "Mailing stopped: Summer",
      ]);

      yield* sql`alter table campaign_recipients drop constraint broken`;
      yield* operation(Campaigns.resume(begun, goingOn));
      yield* begin(planned);
      yield* pass(5);
      assert.strictEqual((yield* progressOf(begun))[0], "sent");
      assert.strictEqual((yield* progressOf(planned))[0], "sent");
    }),
  );

  test.effect("leave out who does not want them any more, and try again what failed", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer("Ada", { marketing: "all" });
      const bob = yield* World.addCustomer("Bob", { marketing: "all" });
      const cleo = yield* World.addCustomer("Cleo", { marketing: "all" });
      const dora = yield* World.addCustomer("Dora", { marketing: "all" });
      yield* World.addCustomer("Emil");
      const id = yield* operation(Campaigns.add(campaign({ isMarketing: true })));
      yield* Post.answer(bob.email, "Refused");
      yield* begin(id);
      yield* change(cleo.id, { marketing: "none" });
      yield* change(dora.id, { status: "closed", closing: World.closed });
      yield* pass(5);
      assert.deepStrictEqual(yield* progressOf(id), ["sent", { waiting: 0, sent: 1, failed: 1, skipped: 2 }]);
      const failed = yield* inquiry(Campaigns.receipts(id, { state: "failed" }));
      assert.deepStrictEqual(
        Array.map(failed.entries, ({ customer, error }) => [customer.name, error]),
        [["Bob", "Not now."]],
      );

      yield* Post.answer(bob.email);
      yield* operation(Campaigns.step(id, "retry"));
      yield* World.work;
      assert.deepStrictEqual(yield* progressOf(id), ["sent", { waiting: 0, sent: 2, failed: 0, skipped: 2 }]);
      assert.deepStrictEqual(yield* Post.addressesWritten, [ada.email, bob.email]);
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("One mail with news in a quarter", (test) => {
  test.effect("is all that somebody gets who wants no more, and the next one comes in the next quarter", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer("Ada", { marketing: "quarterly" });
      const bob = yield* World.addCustomer("Bob", { marketing: "all" });
      const send = Effect.gen(function* () {
        const id = yield* operation(Campaigns.add(campaign({ isMarketing: true })));
        yield* begin(id);
        return id;
      });
      yield* send;
      assert.deepStrictEqual(yield* Post.addressesWritten, [ada.email, bob.email]);

      yield* Post.clear;
      assert.deepStrictEqual(yield* inquiry(Campaigns.reach({ conditions: anyCustomer, isMarketing: true })), {
        customers: 1,
        skipped: 1,
      });
      const next = yield* operation(Campaigns.add(campaign({ isMarketing: true })));
      const passedOver = yield* inquiry(Campaigns.readers(next, { kind: "skipped" }));
      assert.deepStrictEqual(
        Array.map(passedOver.entries, ({ name, skipped }) => [name, skipped]),
        [["Ada", "quarter"]],
      );
      yield* begin(next);
      assert.deepStrictEqual(yield* Post.addressesWritten, [bob.email]);
      // What is no news goes to everybody.
      assert.strictEqual(yield* reach(anyCustomer), 2);

      yield* Post.clear;
      yield* World.setDay("2025-03-31");
      assert.strictEqual(yield* reach(anyCustomer, true), 1);
      yield* World.setDay("2025-04-01");
      yield* send;
      assert.deepStrictEqual(yield* Post.addressesWritten, [ada.email, bob.email]);
    }),
  );

  test.effect("does not come twice where another one is on its way, and can be tried again if it failed", () =>
    Effect.gen(function* () {
      const bob = yield* World.addCustomer("Bob", { marketing: "all" });
      const ada = yield* World.addCustomer("Ada", { marketing: "quarterly" });
      const id = yield* operation(Campaigns.add(campaign({ isMarketing: true, portion: 1 })));
      yield* begin(id);
      const mailing = {
        audience: { _tag: "Customers", ids: [ada.id, bob.id] },
        draft,
        templateId: null,
        isMarketing: true,
      } as const;
      yield* Post.answer(ada.email, "Refused");
      assert.deepStrictEqual(yield* operation(Mails.send(mailing)), { customers: 2 });
      yield* pass(6);
      assert.deepStrictEqual(yield* progressOf(id), ["sent", { waiting: 0, sent: 1, failed: 0, skipped: 1 }]);
      assert.deepStrictEqual(yield* operation(Mails.send(mailing)), { customers: 1 });
    }),
  );

  test.effect("is not made up for by one that goes out by itself and whose day has passed", () =>
    Effect.gen(function* () {
      yield* World.addCustomer("Ada", { marketing: "quarterly", newsOn: CalendarDate.make("2025-01-02") });
      yield* operation(FollowUps.add(followUp({ _tag: "Registered", days: 1 }, { isMarketing: true })));
      yield* World.liveThrough(addDays(World.begin, 1));
      yield* World.setDay("2025-04-01");
      yield* World.liveThrough("2025-04-02");
      assert.isEmpty(yield* Post.letters);
      World.isWith((yield* inquiry(FollowUps.list))[0], { sent: 0, lastSentAt: null });
    }),
  );
});

/** Says of all that was done that it was on this day. The database notes that by its own clock. */
const doneOn = (day: string) =>
  operation(
    Writer.use((writer) =>
      writer.update(tables.activities).set({ createdAt: DateTime.makeUnsafe(`${day}T12:00:00Z`) }),
    ),
  );

layer(Post.layer, { buildPerTest: true })("What comes of a campaign", (test) => {
  test.effect("is told as far as it came soon after it", () =>
    Effect.gen(function* () {
      yield* Desk.addDepartment("Support", { email: Post.desk });
      const grace = yield* World.addCustomer("Grace", { marketing: "all" });
      const alan = yield* World.addCustomer("Alan", { marketing: "all" });
      const id = yield* operation(Campaigns.add(campaign({ isMarketing: true })));
      yield* begin(id);
      const letter = yield* Post.letterTo(grace.email);
      yield* Post.receive({ from: grace.email, subject: "Re: News", headers: Post.answering(letter) });
      yield* World.onAccount(alan.id, Accounts.chooseNews("none"));
      yield* doneOn("2025-01-20");

      World.isWith(yield* inquiry(Campaigns.find(id)), { reactions: { answered: 1, ended: 1 } });
      const answered = yield* inquiry(Campaigns.receipts(id, { only: "answered" }));
      assert.deepStrictEqual(
        Array.map(answered.entries, ({ answer, customer }) => [customer.name, answer !== null]),
        [["Grace", true]],
      );
      const ended = yield* inquiry(Campaigns.receipts(id, { only: "ended" }));
      assert.deepStrictEqual(
        Array.map(ended.entries, ({ customer, endedNewsAt }) => [customer.name, endedNewsAt !== null]),
        [["Alan", true]],
      );

      // What somebody wants a month later says nothing of this mail.
      yield* doneOn("2025-02-20");
      World.isWith(yield* inquiry(Campaigns.find(id)), { reactions: { answered: 1, ended: 0 } });
    }),
  );
});

const followUp = (moment: Moment, values: Partial<FollowUpInput> = {}): FollowUpInput => ({
  name: "Welcome",
  enabled: true,
  conditions: { moment, customers: anyCustomer },
  draft,
  isMarketing: false,
  ...values,
});

layer(Post.layer, { buildPerTest: true })("Follow-ups", (test) => {
  test.effect("go out once for each event, some days after or before it", () =>
    Effect.gen(function* () {
      const grace = yield* World.addCustomer("Grace", { createdAt: DateTime.makeUnsafe("2025-01-13T12:00:00Z") });
      // It was too late for those who came before.
      yield* World.addCustomer("Old", { createdAt: DateTime.makeUnsafe("2024-01-01T12:00:00Z") });
      yield* operation(FollowUps.add(followUp({ _tag: "Registered", days: 3 })));
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const other = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* operation(
        FollowUps.add(
          followUp({ _tag: "Renewal", days: 7, of: { ...anyService, products: [plan] } }, { name: "Soon" }),
        ),
      );
      yield* operation(FollowUps.add(followUp({ _tag: "Ordered", days: 2, of: anyService }, { name: "Thanks" })));
      yield* World.running(grace.id, plan);
      yield* World.running(grace.id, other);
      const sent = Effect.map(inquiry(FollowUps.list), (all) =>
        Array.map(all, ({ name, sent: number }) => [name, number]),
      );

      yield* World.liveThrough("2025-01-15");
      assert.deepStrictEqual(yield* sent, [
        ["Soon", 0],
        ["Thanks", 0],
        ["Welcome", 0],
      ]);
      // The daily work did not run on the 16th, and makes up for that.
      yield* World.liveThrough("2025-01-17");
      yield* World.liveThrough("2025-01-18");
      assert.deepStrictEqual(yield* sent, [
        ["Soon", 0],
        ["Thanks", 2],
        ["Welcome", 1],
      ]);
      yield* World.liveThrough("2025-02-08");
      yield* World.liveThrough("2025-02-09");
      assert.deepStrictEqual(yield* sent, [
        ["Soon", 1],
        ["Thanks", 2],
        ["Welcome", 1],
      ]);
    }),
  );

  test.effect("do not make up for the time in which they were off, and leave out who wants no news", () =>
    Effect.gen(function* () {
      yield* World.addCustomer("Grace", { createdAt: DateTime.makeUnsafe("2025-01-15T12:00:00Z"), marketing: "all" });
      yield* World.addCustomer("Quiet", { createdAt: DateTime.makeUnsafe("2025-01-20T12:00:00Z") });
      const welcome = followUp({ _tag: "Registered", days: 1 }, { isMarketing: true });
      const id = yield* operation(FollowUps.add({ ...welcome, enabled: false }));
      yield* World.liveThrough("2025-01-16");
      yield* World.setDay("2025-01-18");
      yield* operation(FollowUps.edit(id, welcome));
      yield* World.liveThrough("2025-01-21");
      assert.isEmpty(yield* Post.letters);
      yield* World.addCustomer("New", { createdAt: DateTime.makeUnsafe("2025-01-21T12:00:00Z"), marketing: "all" });
      yield* World.liveThrough("2025-01-22");
      assert.lengthOf(yield* Post.letters, 1);
    }),
  );

  test.effect("win back those whose service has ended, unless they have another", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const grace = yield* World.addCustomer("Grace");
      const alan = yield* World.addCustomer("Alan");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const gone = yield* World.running(grace.id, plan);
      const left = yield* World.running(alan.id, plan);
      yield* World.running(alan.id, plan);
      yield* sql`update services set status = 'terminated', terminated_on = '2025-01-15'
        where id in ${sql.in([gone.id, left.id])}`;
      // It ends in this state if the customer asked for it.
      yield* sql`update services set status = 'cancelled' where id = ${gone.id}`;
      const none = { ...anyService, statuses: ["active" as const], atLeast: 0, atMost: 0 };
      yield* operation(
        FollowUps.add(
          followUp(
            { _tag: "Ended", days: 10, of: anyService },
            {
              conditions: {
                moment: { _tag: "Ended", days: 10, of: anyService },
                customers: { ...anyCustomer, services: [none] },
              },
            },
          ),
        ),
      );
      yield* Post.clear;
      yield* World.liveThrough("2025-01-24");
      yield* World.liveThrough("2025-01-25");
      const news = Array.filter(yield* Post.letters, ({ subject }) => subject === "News");
      assert.deepStrictEqual(
        Array.map(news, ({ to }) => to.address),
        [grace.email],
      );
    }),
  );
});
