import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Exit, Schema } from "effect";

import { PriceChange, PriceChangePreview } from "#domain/PriceChanges";
import { HostName } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, operation } from "#server/Operation";
import * as PriceChanges from "#server/PriceChanges";
import * as Renewals from "#server/Renewals";
import * as Services from "#server/Services";

import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const services = { _tag: "Services", products: [], cycles: [], statuses: [] } as const;
const domains = { _tag: "Domains", extensions: [], years: [], statuses: [] } as const;
const exactly = (amount: number) => ({ price: { _tag: "Exactly", amount } }) as const;
const raised = (percent: number) => ({ _tag: "RaisedByShare", rate: percent * 1000 }) as const;

/** A change as it comes over the API: five percent more for everything in dollars, unless it says otherwise. */
const changeOf = (values: Partial<typeof PriceChange.Encoded>) =>
  Schema.decodeEffect(PriceChange)({ of: services, currency: "USD", present: null, price: raised(5), ...values });

const previewOf = (values: Partial<typeof PriceChange.Encoded>) =>
  Effect.flatMap(changeOf(values), (change) => inquiry(PriceChanges.preview(change)));

/** What would change, as `count of customers: now > next × count`. */
const told = (values: Partial<typeof PriceChange.Encoded>) =>
  Effect.map(previewOf(values), ({ count, customers, prices }) => [
    `${count} of ${customers}`,
    ...Array.map(prices, (price) => `${price.now.amount} > ${price.next.amount} × ${price.count}`),
  ]);

const make = (values: Partial<typeof PriceChange.Encoded>, count: number) =>
  Effect.flatMap(changeOf(values), (change) => operation(PriceChanges.make({ change, count })));

const priceOf = (service: Parameters<typeof World.serviceNow>[0]) =>
  Effect.map(World.serviceNow(service), ({ recurringAmount }): number => recurringAmount);

layer(World.layer, { buildPerTest: true })("New prices for what runs", (test) => {
  test.effect("are told before, and count from the next invoice on", () =>
    Effect.gen(function* () {
      yield* World.setRules({ invoiceDaysBefore: { months: 5, years: 5, domains: 5 } });
      const ada = yield* World.addCustomer("Ada");
      const bob = yield* World.addCustomer("Bob");
      const small = yield* World.addProduct({ prices: { monthly: 1000, annually: 10_000 } });
      const big = yield* World.addProduct({ prices: { monthly: 1050 } });
      const own = yield* World.running(ada.id, small);
      const yearly = yield* World.running(ada.id, small, {}, "annually");
      const other = yield* World.running(bob.id, small);
      const large = yield* World.running(bob.id, big);

      yield* Schema.decodeEffect(Schema.toType(PriceChangePreview), exact)(yield* previewOf({}));
      assert.deepStrictEqual(yield* told({}), ["4 of 2", "1000 > 1050 × 2", "10000 > 10500 × 1", "1050 > 1103 × 1"]);
      const monthly = { of: { ...services, cycles: ["monthly"] } } as const;
      assert.deepStrictEqual(yield* told(monthly), ["3 of 2", "1000 > 1050 × 2", "1050 > 1103 × 1"]);
      assert.deepStrictEqual(yield* told({ of: { ...services, products: [big] } }), ["1 of 1", "1050 > 1103 × 1"]);
      assert.deepStrictEqual(yield* told({ present: 1000 }), ["2 of 2", "1000 > 1050 × 2"]);
      assert.deepStrictEqual(yield* told({ of: { ...services, statuses: ["suspended"] } }), ["0 of 0"]);
      assert.strictEqual(yield* priceOf(own.id), 1000, "nothing is changed by asking");

      yield* World.setDay("2025-02-12");
      yield* World.onAccount(ada.id, Renewals.invoice);
      const [open] = yield* World.unpaid(ada.id);
      assert.deepStrictEqual(yield* make(monthly, 3), { count: 3 });
      // Each price is changed once, also where the new one is the old one of another.
      assert.deepStrictEqual(
        yield* Effect.forEach([own, yearly, other, large], ({ id }) => priceOf(id)),
        [1050, 10_000, 1050, 1103],
      );
      assert(open !== undefined);
      World.isWith(yield* World.invoiceNow(open.id), { total: 1000 });
      yield* World.onAccount(bob.id, Renewals.invoice);
      assert.deepStrictEqual(
        Array.flatMap(yield* World.unpaid(bob.id), ({ items }) => Array.map(items, ({ amount }): number => amount)),
        [1050, 1103],
      );
    }),
  );

  test.effect("are not made if something else would change than was told", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(id, product);
      assert.deepStrictEqual(yield* told({}), ["1 of 1", "1000 > 1050 × 1"]);
      yield* World.running(id, product);
      World.isWith(yield* Effect.flip(make({}, 1)), { _tag: "Refused", rule: "price_change_outdated" });
      assert.strictEqual(yield* priceOf(service.id), 1000);
      World.isWith(yield* Effect.flip(previewOf({ currency: "EUR" })), { rule: "currency_not_offered" });

      // Two who press at the same time do not raise the prices twice.
      const both = yield* Effect.all(
        [Effect.exit(make({ present: 1000 }, 2)), Effect.exit(make({ present: 1000 }, 2))],
        {
          concurrency: "unbounded",
        },
      );
      assert.lengthOf(Array.filter(both, Exit.isSuccess), 1);
      assert.strictEqual(yield* priceOf(service.id), 1050);
    }),
  );

  test.effect("leave alone what is free, ended or the same", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const free = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 0 } }));
      const ended = yield* World.running(id, product);
      yield* World.running(id, product);
      yield* World.onAccount(id, Effect.flatMap(Services.serviceOf(ended.id), Services.ended));
      assert.deepStrictEqual(yield* told(exactly(1200)), ["1 of 1", "1000 > 1200 × 1"]);
      assert.deepStrictEqual(yield* told(exactly(1000)), ["0 of 0"]);
      assert.deepStrictEqual(yield* told({ price: { _tag: "Lowered", amount: 1500 } }), ["1 of 1", "1000 > 0 × 1"]);
      // Who means what is free has to say so.
      assert.deepStrictEqual(yield* told({ ...exactly(100), present: 0 }), ["1 of 1", "0 > 100 × 1"]);
      assert.deepStrictEqual(yield* make({ ...exactly(100), present: 0 }, 1), { count: 1 });
      assert.strictEqual(yield* priceOf(free.id), 100);
    }),
  );

  test.effect("are for domains too, by extension and years", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { invoice } = yield* World.order(id, {
        domains: [World.cartDomain("one.com"), World.cartDomain("two.com")],
      });
      yield* World.pay(invoice, "1");
      yield* World.work;
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.domains)
            .set({ years: 2 })
            .where(eq(tables.domains.name, HostName.make("two.com"))),
        ),
      );
      const domain = yield* World.onlyDomain;
      World.isWith(yield* previewOf({ of: domains }), { count: 2, customers: 1 });
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.domains).set({ status: "pending_registration" }).where(eq(tables.domains.id, domain.id)),
        ),
      );
      World.isWith(yield* previewOf({ of: domains }), { count: 2 });
      World.isWith(yield* previewOf({ of: { ...domains, extensions: [".net"] } }), { count: 0 });
      World.isWith(yield* previewOf({ of: { ...domains, extensions: [".com"], years: [2] } }), { count: 1 });
      const single = { of: { ...domains, years: [domain.years] }, price: { _tag: "Raised", amount: 100 } } as const;
      yield* make(single, 1);
      World.isWith(yield* World.domainNow(domain.id), { recurringAmount: domain.recurringAmount + 100 });
    }),
  );
});
