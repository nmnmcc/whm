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
import * as Campaigns from "#server/Campaigns";
import { choices } from "#server/Conditions";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as FollowUps from "#server/FollowUps";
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
    String.startsWith("Campaign stopped"),
  ),
);

/** Lets minutes pass, with what they bring. */
const pass = (minutes: number) =>
  Effect.gen(function* () {
    yield* TestClock.adjust(Duration.minutes(minutes));
    yield* Campaigns.advance;
    yield* World.work;
  });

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
        marketing: true,
        createdAt: DateTime.makeUnsafe("2025-01-10T12:00:00Z"),
      });
      yield* World.addCustomer("Cleo", { status: "closed", marketing: true });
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
      yield* operation(Campaigns.start(id, null));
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
      yield* operation(Campaigns.start(id, null));
      yield* World.work;
      assert.deepStrictEqual(yield* progressOf(id), ["sending", { waiting: 3, sent: 2, failed: 0, skipped: 0 }]);
      // Who comes later was not meant.
      yield* World.addCustomer("Late");
      yield* pass(4);
      assert.deepStrictEqual(yield* progressOf(id), ["sending", { waiting: 3, sent: 2, failed: 0, skipped: 0 }]);
      yield* operation(Campaigns.step(id, "pause"));
      yield* pass(10);
      assert.deepStrictEqual(yield* progressOf(id), ["paused", { waiting: 3, sent: 2, failed: 0, skipped: 0 }]);
      yield* operation(Campaigns.step(id, "resume"));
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
      yield* operation(Campaigns.start(id, DateTime.addDuration(now, Duration.minutes(1))));
      yield* TestClock.adjust(Duration.minutes(1));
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
      yield* World.work;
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
      yield* operation(Campaigns.start(id, null));
      yield* World.work;
      yield* pass(5);
      const { halt, progress, status } = yield* inquiry(Campaigns.find(id));
      assert.deepStrictEqual(halt, { _tag: "Failures", failed: 3, of: 12, detail: "Not now." });
      assert.deepStrictEqual([status, progress.waiting], ["paused", 24]);
      yield* World.work;
      assert.deepStrictEqual(yield* stopped, ["Campaign stopped: Spring"]);

      yield* operation(Campaigns.step(id, "resume"));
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
      yield* operation(Campaigns.start(begun, null));
      const soon = DateTime.addDuration(yield* DateTime.now, Duration.minutes(5));
      yield* operation(Campaigns.start(planned, soon));
      yield* sql`alter table campaign_recipients add constraint broken check (ordered_at is null) not valid`;
      yield* pass(5);
      const halt = { _tag: "Trouble", trouble: { _tag: "Fault" } } as const;
      assert.deepStrictEqual(yield* restOf(begun), ["paused", false, halt, 2]);
      assert.deepStrictEqual(yield* restOf(planned), ["draft", true, halt, 0]);
      yield* World.work;
      assert.deepStrictEqual(Array.sort(yield* stopped, Order.String), [
        "Campaign stopped: Spring",
        "Campaign stopped: Summer",
      ]);

      yield* sql`alter table campaign_recipients drop constraint broken`;
      yield* operation(Campaigns.step(begun, "resume"));
      yield* operation(Campaigns.start(planned, null));
      yield* pass(5);
      assert.strictEqual((yield* progressOf(begun))[0], "sent");
      assert.strictEqual((yield* progressOf(planned))[0], "sent");
    }),
  );

  test.effect("leave out who does not want them any more, and try again what failed", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer("Ada", { marketing: true });
      const bob = yield* World.addCustomer("Bob", { marketing: true });
      const cleo = yield* World.addCustomer("Cleo", { marketing: true });
      const dora = yield* World.addCustomer("Dora", { marketing: true });
      yield* World.addCustomer("Emil");
      const id = yield* operation(Campaigns.add(campaign({ isMarketing: true })));
      yield* Post.answer(bob.email, "Refused");
      yield* operation(Campaigns.start(id, null));
      yield* World.work;
      yield* change(cleo.id, { marketing: false });
      yield* change(dora.id, { status: "closed" });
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
      yield* World.addCustomer("Grace", { createdAt: DateTime.makeUnsafe("2025-01-15T12:00:00Z"), marketing: true });
      yield* World.addCustomer("Quiet", { createdAt: DateTime.makeUnsafe("2025-01-20T12:00:00Z") });
      const welcome = followUp({ _tag: "Registered", days: 1 }, { isMarketing: true });
      const id = yield* operation(FollowUps.add({ ...welcome, enabled: false }));
      yield* World.liveThrough("2025-01-16");
      yield* World.setDay("2025-01-18");
      yield* operation(FollowUps.edit(id, welcome));
      yield* World.liveThrough("2025-01-21");
      assert.isEmpty(yield* Post.letters);
      yield* World.addCustomer("New", { createdAt: DateTime.makeUnsafe("2025-01-21T12:00:00Z"), marketing: true });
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
