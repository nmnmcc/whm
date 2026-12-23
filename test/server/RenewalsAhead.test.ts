import { assert, layer } from "@effect/vitest";
import { Array, Effect, Predicate, Schema, Struct } from "effect";

import type { Refused } from "#domain/Errors";
import type { CustomerId, ServiceId } from "#domain/Ids";
import { OrderView } from "#domain/Orders";
import { PromotionCode } from "#domain/Promotions";
import { Rate } from "#domain/Rate";
import { type DaysAhead, earliest } from "#domain/Renewals";
import { CartQuote } from "#domain/Store";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Renewals from "#server/Renewals";
import * as Services from "#server/Services";
import * as Store from "#server/Store";
import * as Upgrades from "#server/Upgrades";
import * as Withdrawals from "#server/Withdrawals";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const offers = (id: CustomerId) => inquiry(ofAccount(id)(Renewals.offers({})));
const pricesOf = (id: CustomerId) =>
  Effect.map(
    offers(id),
    Array.map(({ price }): number => price.amount),
  );
const namesOf = (id: CustomerId) =>
  Effect.map(
    offers(id),
    Array.map(({ service }) => service.id),
  );

const renew = (id: CustomerId, ...renewedServices: ReadonlyArray<ServiceId>) => World.order(id, { renewedServices });

const quote = (customerId: CustomerId | null, ...renewedServices: ReadonlyArray<ServiceId>) =>
  inquiry(
    Store.quote(
      { products: [], domains: [], renewals: [], renewedServices, promotion: null },
      { customerId, language: "en" },
    ),
  );

const refused = <A, E extends object, R>(
  effect: Effect.Effect<A, E, R>,
  refusal: Partial<Pick<Refused, "part" | "rule">>,
) => Effect.map(Effect.flip(effect), (error) => World.isWith(error, { _tag: "Refused", ...refusal }));

const linesOf = (id: CustomerId) =>
  Effect.map(World.unpaid(id), (invoices) =>
    Array.flatMap(invoices, ({ items }) =>
      Array.map(items, ({ amount, periodEnd, periodStart }) => `${amount} from ${periodStart} to ${periodEnd}`),
    ),
  );

/** A customer with a service for 10 dollars a month that is paid for until 15 February, when customers can renew early. */
const start = (values: Partial<typeof tables.products.$inferInsert> = {}) =>
  Effect.gen(function* () {
    yield* World.setRules({ renewAhead: true });
    const { id } = yield* World.addCustomer();
    const product = yield* World.addProduct({ prices: { monthly: 1000 }, values });
    const service = yield* World.running(id, product);
    return { id, product, service };
  });

/** Has the only product say for itself how early it can be renewed. */
const early = (days: DaysAhead | null) =>
  operation(Writer.use((writer) => writer.update(tables.products).set({ renewAhead: days })));

layer(World.layer, { buildPerTest: true })("A renewal ahead of time", (test) => {
  test.effect("is ordered like everything else, and moves the next due date when it is paid", () =>
    Effect.gen(function* () {
      const { id, product, service } = yield* start();
      assert.deepStrictEqual(yield* pricesOf(id), [1000]);
      const [offered, ...others] = yield* offers(id);
      assert.deepStrictEqual(others, []);
      World.isWith(offered, {
        service: { id: service.id, domain: service.domain, product: { en: "Plan 1" } },
        quantity: 1,
        period: { start: "2025-02-15", end: "2025-03-15" },
      });
      const quoted = yield* quote(id, service.id);
      yield* Schema.decodeEffect(Schema.toType(CartQuote), exact)(quoted);
      const [renewed] = quoted.renewedServices;
      World.isWith(renewed, { serviceId: service.id });

      const { invoice, order } = yield* World.order(id, {
        products: [World.cartProduct(product)],
        renewedServices: [service.id],
      });
      assert.strictEqual(invoice.total, 2000);
      const billed = Array.filter((yield* World.invoiceNow(invoice.id)).items, (item) => item.serviceId === service.id);
      assert.deepStrictEqual(
        renewed?.lines,
        Array.map(billed, ({ amount, description }) => ({ amount, description })),
      );
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-15", nextInvoice: "2025-02-15" });
      assert.deepStrictEqual(yield* namesOf(id), [], "it is on an open invoice already");
      yield* refused(renew(id, service.id), { rule: "invoice_renewal_exists" });

      const view = yield* inquiry(Orders.staffView(order.id));
      assert.deepStrictEqual(Array.map(view.renewedServices, Struct.pick(["id", "period"])), [
        { id: service.id, period: { start: "2025-02-15", end: "2025-03-15" } },
      ]);
      assert.notStrictEqual(view.services[0]?.id, service.id);

      yield* World.pay(invoice, "1");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-03-15", nextInvoice: "2025-03-15" });
      yield* World.work;
      yield* World.liveThrough("2025-02-28");
      assert.deepStrictEqual(yield* linesOf(id), ["1000 from 2025-02-15 to 2025-03-15"], "only the other service");
      yield* World.liveThrough("2025-03-01");
      assert.include(yield* linesOf(id), "1000 from 2025-03-15 to 2025-04-15");
    }),
  );

  test.effect("needs nobody who looks at it when there is nothing else in the order", () =>
    Effect.gen(function* () {
      const { id, service } = yield* start();
      yield* World.setRules({ renewAhead: true, acceptPaidOrders: false });
      const { invoice, order } = yield* renew(id, service.id);
      yield* World.pay(invoice, "1");
      const view = yield* inquiry(ofAccount(id)(Orders.view(order.id)));
      yield* Schema.decodeEffect(Schema.toType(OrderView), exact)(view);
      World.isWith(view, { status: "active", services: [], domains: [] });
      assert.deepStrictEqual(yield* World.waiting, []);
    }),
  );

  test.effect("is billed as usual when it is not paid until then", () =>
    Effect.gen(function* () {
      const { id, service } = yield* start();
      const { invoice } = yield* renew(id, service.id);
      yield* World.liveThrough("2025-01-31");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid" });
      yield* World.liveThrough("2025-02-01");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled" });
      const [usual, ...others] = yield* World.unpaid(id);
      assert.deepStrictEqual(others, []);
      World.isWith(usual, { owed: true, total: 1000, dueOn: "2025-02-15" });
    }),
  );

  test.effect("leaves nothing behind when the order is cancelled", () =>
    Effect.gen(function* () {
      const { id, service } = yield* start();
      const { invoice, order } = yield* renew(id, service.id);
      yield* operation(
        Orders.withOwnerOf(order.id)(Withdrawals.withdraw(order.id, { as: "cancelled", endsRunning: false })),
      );
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled" });
      World.isWith(yield* World.serviceNow(service.id), { status: "active", nextDue: "2025-02-15" });
      assert.deepStrictEqual(yield* namesOf(id), [service.id]);
    }),
  );

  test.effect("is possible only as early as the product says, or the settings", () =>
    Effect.gen(function* () {
      const { id, product, service } = yield* start();
      const isOffered = Effect.map(namesOf(id), Array.contains(service.id));

      yield* World.setRules({ renewAhead: true, renewAheadDays: { ...earliest, monthly: 10 } });
      yield* World.setDay("2025-02-04");
      assert.isFalse(yield* isOffered);
      yield* refused(renew(id, service.id), { rule: "renewal_not_offered" });
      yield* World.setDay("2025-02-05");
      assert.isTrue(yield* isOffered);
      yield* early({ ...earliest, monthly: 9 });
      assert.isFalse(yield* isOffered);
      yield* early({ ...earliest, monthly: 0 });
      yield* World.setDay("2025-02-15");
      assert.isFalse(yield* isOffered, "never, not even on the day itself");
      yield* early(null);
      assert.isTrue(yield* isOffered);
      yield* World.setRules({ renewAhead: false });
      assert.isFalse(yield* isOffered);
      yield* refused(World.order(id, { products: [World.cartProduct(product)], renewedServices: [service.id] }), {
        rule: "renewal_not_offered",
        part: "renewedServices.0",
      });
    }),
  );

  test.effect("of one service offers its add-ons along, as many as it has of them", () =>
    Effect.gen(function* () {
      const { id, product, service } = yield* start();
      const addon = yield* World.addAddon(product, 300, 0, "monthly", { quantities: "scaling" });
      const other = yield* World.running(id, product, {
        products: [{ ...World.cartProduct(product), addons: [{ productId: addon, quantity: 2 }] }],
      });
      const found = yield* inquiry(ofAccount(id)(Renewals.offers({ services: [other.id] })));
      assert.deepStrictEqual(
        Array.map(found, ({ quantity, service: offered }) => [
          offered.id === other.id,
          offered.id === service.id,
          quantity,
        ]),
        [
          [true, false, 1],
          [false, false, 2],
        ],
      );
    }),
  );

  test.effect("is not for strangers, nor for what is cancelled, suspended or free", () =>
    Effect.gen(function* () {
      const { id, service } = yield* start();
      const { id: other } = yield* World.addCustomer("Grace");
      const refusal = { rule: "renewal_not_offered", part: "renewedServices.0" } as const;
      yield* refused(quote(null, service.id), refusal);
      yield* refused(quote(other, service.id), refusal);
      yield* refused(renew(other, service.id), refusal);
      assert.deepStrictEqual(yield* namesOf(other), []);

      const free = yield* World.running(id, yield* World.addProduct({ prices: {}, values: { payType: "free" } }));
      yield* refused(renew(id, free.id), refusal);

      yield* World.onAccount(
        id,
        Services.requestCancellation(service.id, { kind: "end_of_period", reason: "", stopDomain: false }),
      );
      yield* refused(renew(id, service.id), { rule: "cancel_requests_one_open" });
      yield* World.onAccount(id, Services.dismissCancellation(service.id));
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.services).set({ status: "suspended", suspension: { _tag: "Staff", note: "" } }),
        ),
      );
      yield* refused(renew(id, service.id), { rule: "service_not_active" });
      assert.deepStrictEqual(yield* namesOf(id), []);
    }),
  );

  test.effect("pays for no more periods than there are, and for no day after the last one", () =>
    Effect.gen(function* () {
      const { id, service } = yield* start({ periods: 2 });
      const { invoice } = yield* renew(id, service.id);
      yield* World.pay(invoice, "1");
      World.isWith(yield* World.serviceNow(service.id), { status: "completed" });
      yield* World.setDay("2025-03-15");
      assert.deepStrictEqual(yield* namesOf(id), []);

      const brief = yield* World.running(
        id,
        yield* World.addProduct({ prices: { monthly: 1000 }, values: { termDays: 45 } }),
      );
      World.isWith(brief, { nextDue: "2025-04-15", endsOn: "2025-04-29" });
      const [offer] = yield* offers(id);
      assert.deepStrictEqual(yield* pricesOf(id), [467]);
      World.isWith(offer, { period: { start: "2025-04-15", end: "2025-04-29" } });
    }),
  );

  test.effect("costs what the next invoice would, and looking at it changes nothing", () =>
    Effect.gen(function* () {
      yield* World.setRules({ renewAhead: true });
      const { id: groupId } = yield* World.addGroup("Resellers", { discount: Rate.make(10_000) });
      const { id } = yield* World.addCustomer("Ada", { groupId });
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const code = PromotionCode.make("START");
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.promotions).values({
            code,
            discount: { _tag: "Percent", rate: Rate.make(50_000) },
            cycles: [],
            recurring: true,
            renewals: 1,
          }),
        ),
      );
      const service = yield* World.running(id, product, { promotion: code });
      assert.strictEqual(service.recurringAmount, 500);
      const { recurringAmount, promotionId } = service;

      const costs = (amount: number) =>
        Effect.gen(function* () {
          assert.deepStrictEqual(yield* pricesOf(id), [amount]);
          assert.strictEqual((yield* quote(id, service.id)).total, amount);
        });
      yield* costs(450);
      yield* World.pay((yield* renew(id, service.id)).invoice, "1");
      yield* World.setDay("2025-02-20");
      yield* costs(900);
      World.isWith(yield* World.serviceNow(service.id), { recurringAmount, promotionId });
      yield* World.pay((yield* renew(id, service.id)).invoice, "2");
      World.isWith(yield* World.serviceNow(service.id), { recurringAmount: 1000, promotionId: null });
    }),
  );

  test.effect("withdraws a change that was priced for the period before", () =>
    Effect.gen(function* () {
      const { id, product, service } = yield* start();
      const large = yield* World.addProduct({ prices: { monthly: 3000 } });
      yield* World.makeExchangeable(product, large);
      const change = yield* World.onAccount(
        id,
        Upgrades.order(service.id, { productId: large, cycle: "monthly", quantity: 1, choices: [] }),
      );
      assert.isTrue(Predicate.isNotNullish(change));
      yield* renew(id, service.id);
      assert.deepStrictEqual(yield* linesOf(id), ["1000 from 2025-02-15 to 2025-03-15"]);
    }),
  );
});
