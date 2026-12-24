import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, String, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { DomainId, OrderId } from "#domain/Ids";
import { Extension } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as DomainExtras from "#server/DomainExtras";
import * as Domains from "#server/Domains";
import { inquiry, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Renewals from "#server/Renewals";
import * as Store from "#server/Store";
import * as Withdrawals from "#server/Withdrawals";

import * as World from "../support/world.ts";

const refused = { _tag: "Refused", rule: "domain_not_renewable", part: "renewals.0" };
const cents = (amount: number) => Amount.make(amount);

/** Sells three years of a .com domain, which are cheaper than three times one. */
const offerThreeYears = operation(
  Writer.use((writer) =>
    writer
      .insert(tables.tldPrices)
      .values({ tld: Extension.make(".com"), currency: World.usd, years: 3, renew: cents(3000) }),
  ),
);

type Own = Pick<Domains.Domain, "customerId" | "id">;

/** What the customer is offered for their only domain: years with prices, or the day from which it is possible. */
const offered = ({ customerId }: Own) =>
  Effect.map(World.onAccount(customerId, Renewals.renewable({})), ({ entries }) =>
    Array.flatMap(entries, ({ from, offers }) =>
      from === null ? Array.map(offers, ({ price, years }) => `${years}: ${price.amount}`) : [from],
    ),
  );

const orderYears = ({ customerId, id: domainId }: Own, years: number) =>
  World.order(customerId, { renewals: [{ domainId, years }] });

/** The unpaid invoices of the customer, each as its lines. */
const owed = ({ customerId }: Own) =>
  Effect.map(
    World.unpaid(customerId),
    Array.map(({ items }) => Array.map(items, ({ amount, kind }) => `${kind} ${amount}`)),
  );

const paidUntil = (id: DomainId) => Effect.map(World.domainNow(id), ({ nextDue }): string => nextDue);
const heard = World.Outside.use(({ calls }) => Effect.map(Ref.get(calls), Array.filter(String.startsWith("re"))));
const statusOf = (id: OrderId) =>
  Database.use(({ read }) => Effect.map(read.query.orders.findFirst({ where: { id } }), (order) => order?.status));

/** Has the only domain be paid up to a day. */
const payAhead = (nextDue: string) =>
  operation(
    Writer.use((writer) => writer.update(tables.domains).set({ nextDue: CalendarDate.make(nextDue), expiresOn: null })),
  );

layer(World.layer, { buildPerTest: true })("A domain that its customer renews", (test) => {
  test.effect("is paid ahead for the years and at the price of the day, up to ten years", () =>
    Effect.gen(function* () {
      yield* offerThreeYears;
      const { domain } = yield* World.holding();
      assert.deepStrictEqual(yield* offered(domain), ["1: 1200", "3: 3000"]);
      const { invoice, order } = yield* orderYears(domain, 3);
      assert.strictEqual(invoice.total, 3000);
      yield* World.pay(invoice, "three years");
      yield* World.work;
      assert.strictEqual(yield* paidUntil(domain.id), "2029-01-15");
      assert.deepStrictEqual(yield* heard, ["register example.com", "renew 3 example.com"]);
      assert.strictEqual(yield* statusOf(order.id), "active");
      const { renewals } = yield* World.onAccount(domain.customerId, Orders.view(order.id));
      World.isWith(renewals[0], { id: domain.id, name: domain.name, until: CalendarDate.make("2029-01-15") });
      assert.deepStrictEqual(renewals[0]?.billed?.price, World.dollars(3000));
      // What was agreed for each year stays, and is not billed before its time.
      yield* World.liveThrough("2028-12-31");
      assert.deepStrictEqual(yield* owed(domain), []);
      yield* World.liveThrough("2029-01-02");
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 1200"]]);
    }),
  );

  test.effect("is not paid further ahead than ten years", () =>
    Effect.gen(function* () {
      yield* offerThreeYears;
      const { domain } = yield* World.holding();
      yield* payAhead("2033-01-15");
      assert.deepStrictEqual(yield* offered(domain), ["1: 1200"]);
      World.isWith(yield* Effect.flip(orderYears(domain, 3)), refused);
      yield* payAhead("2034-06-01");
      assert.deepStrictEqual(yield* offered(domain), ["2025-06-01"]);
      World.isWith(yield* Effect.flip(orderYears(domain, 1)), refused);
    }),
  );

  test.effect("can be renewed from the day that its extension allows", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding({}, { renewDaysBefore: 30 });
      assert.deepStrictEqual(yield* offered(domain), ["2025-12-16"]);
      World.isWith(yield* Effect.flip(orderYears(domain, 1)), refused);
      yield* World.setDay("2025-12-16");
      assert.deepStrictEqual(yield* offered(domain), ["1: 1200"]);
    }),
  );

  test.effect("is offered alone if one asks for it, and to nobody else", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding();
      const other = yield* World.addCustomer("Bob");
      const namesFor = (customerId: Own["customerId"]) =>
        Effect.map(World.onAccount(customerId, Renewals.renewable({ domains: [domain.id] })), ({ entries }) =>
          Array.map(entries, ({ name }): string => name),
        );
      assert.deepStrictEqual(yield* namesFor(domain.customerId), [domain.name]);
      assert.deepStrictEqual(yield* namesFor(other.id), []);
    }),
  );

  test.effect("is renewed by nobody else", () =>
    Effect.gen(function* () {
      const { domain } = yield* World.holding();
      const { id: customerId } = yield* World.addCustomer("Bob");
      const cart = {
        products: [],
        domains: [],
        renewals: [{ domainId: domain.id, years: 1 }],
        renewedServices: [],
        promotion: null,
      };
      World.isWith(yield* Effect.flip(orderYears({ customerId, id: domain.id }, 1)), refused);
      World.isWith(yield* Effect.flip(inquiry(Store.quote(cart, { customerId: null, language: "en" }))), refused);
      const quoted = yield* inquiry(Store.quote(cart, { customerId: domain.customerId, language: "en" }));
      assert.strictEqual(quoted.total, 1200);
      assert.deepStrictEqual(Array.map(quoted.renewals, Struct.get("domainId")), [domain.id]);
    }),
  );

  test.effect("is billed once, in place of the renewal that comes by itself", () =>
    Effect.gen(function* () {
      yield* offerThreeYears;
      const { domain } = yield* World.holding();
      yield* World.liveThrough("2026-01-02");
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 1200"]]);
      const { invoice, order } = yield* orderYears(domain, 3);
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 3000"]]);
      // A card may be charged for it, as it would have been before.
      assert.isTrue(invoice.owed);
      yield* World.liveThrough("2026-01-03");
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 3000"]]);

      // Another order is for the same time and takes its place.
      const next = yield* orderYears(domain, 1);
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 1200"]]);
      assert.strictEqual(yield* statusOf(order.id), "cancelled");

      // Whoever does not want it to renew by itself may still want what they have ordered.
      yield* World.onAccount(domain.customerId, Domains.setAutoRenew(domain.id, false));
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 1200"]]);
      yield* World.onAccount(domain.customerId, Domains.setAutoRenew(domain.id, true));

      yield* operation(
        Orders.withOwnerOf(next.order.id)(Withdrawals.withdraw(next.order.id, { as: "cancelled", endsRunning: false })),
      );
      assert.deepStrictEqual(yield* owed(domain), []);
      yield* World.liveThrough("2026-01-04");
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 1200"]]);
    }),
  );

  test.effect("keeps its extras, for which nobody pays twice", () =>
    Effect.gen(function* () {
      yield* offerThreeYears;
      yield* World.charge({ idProtection: cents(365) });
      const { domain } = yield* World.holding();
      yield* World.liveThrough("2026-01-02");
      const extra = yield* World.onAccount(domain.customerId, DomainExtras.order(domain.id, "idProtection"));
      assert(extra !== undefined);
      yield* World.pay(extra, "until the renewal");
      const [, ahead] = yield* World.unpaid(domain.customerId);
      assert(ahead !== undefined);
      yield* World.pay(ahead, "the year after");
      assert.deepStrictEqual(yield* offered(domain), ["1: 1200", "3: 3730"]);
      const { invoice } = yield* orderYears(domain, 3);
      assert.strictEqual(invoice.total, 3730);
      yield* World.pay(invoice, "three years");
      yield* World.work;
      assert.strictEqual(yield* paidUntil(domain.id), "2029-01-15");
      yield* World.liveThrough("2029-01-02");
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 1200", "domain_extra 365"]]);
    }),
  );

  test.effect("is got back after its expiry, with the fee of the period that it is in", () =>
    Effect.gen(function* () {
      yield* World.charge({ grace: cents(500), redemption: cents(8000) });
      const { domain } = yield* World.holding({}, { graceDays: 10, redemptionDays: 10 });
      yield* World.onAccount(domain.customerId, Domains.setAutoRenew(domain.id, false));
      yield* World.liveThrough("2026-01-16");
      assert.deepStrictEqual(yield* offered(domain), ["1: 1700"]);
      const { order } = yield* orderYears(domain, 1);
      // The order is not paid before the next period begins, whose fee is another one.
      yield* World.liveThrough("2026-01-26");
      assert.strictEqual(yield* statusOf(order.id), "cancelled");
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 1200", "domain_late 8000"]]);
      assert.deepStrictEqual(yield* offered(domain), ["1: 9200"]);
      const { invoice } = yield* orderYears(domain, 1);
      assert.deepStrictEqual(yield* owed(domain), [["domain_renew 1200", "domain_late 8000"]]);
      yield* World.pay(invoice, "back");
      yield* World.work;
      assert.deepStrictEqual(yield* heard, ["register example.com", "restore example.com", "renew 1 example.com"]);
      assert.strictEqual((yield* World.domainNow(domain.id)).status, "active");
      yield* World.liveThrough("2027-01-16");
      yield* World.liveThrough("2027-02-16");
      assert.deepStrictEqual(yield* offered(domain), []);
      World.isWith(yield* Effect.flip(orderYears(domain, 1)), refused);
    }),
  );
});
