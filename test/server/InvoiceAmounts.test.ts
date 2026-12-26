import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashSet, Ref, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import type { OwnInvoiceView } from "#domain/Invoices";
import * as Rate from "#domain/Rate";
import { CountryCode } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Modules from "#server/Modules";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as OwnInvoices from "#server/OwnInvoices";
import * as TaxIds from "#server/TaxIds";
import * as TaxRules from "#server/TaxRules";
import * as Upgrades from "#server/Upgrades";

import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

const view = (customerId: CustomerId, id: InvoiceId) => inquiry(ofAccount(customerId)(OwnInvoices.view(id)));

/** What the lines of an invoice say of their amounts, which the parts come to. */
const said = ({ lines }: OwnInvoiceView) =>
  Array.map(lines, ({ amount, parts }) => {
    if (Array.isReadonlyArrayNonEmpty(parts)) {
      assert.strictEqual(Amount.sumAll(Array.map(parts, Struct.get("amount"))), amount);
    }
    return Array.map(parts, ({ amount: part, days, name, of, price }) => [name, price, `${days} of ${of}`, part]);
  });

/** The world is at the 15th of January. */
layer(World.layer, { buildPerTest: true })("An invoice says how its amounts come about:", (test) => {
  test.effect("by the days of a month that has begun, and the one after it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const values = { billingDay: 1, chargeNextDays: 20 };
      const alone = yield* World.addProduct({
        prices: { monthly: 3100 },
        values: { billingDay: 1, chargeNextDays: 0 },
      });
      const both = yield* World.addProduct({ prices: { monthly: 3100 }, values });
      const whole = yield* World.addProduct({ prices: { monthly: 3100 } });
      const partsOf = Effect.fnUntraced(function* (...products: ReadonlyArray<typeof alone>) {
        const { invoice } = yield* World.order(id, {
          products: Array.map(products, (product) => World.cartProduct(product)),
        });
        return said(yield* view(id, invoice.id));
      });
      assert.deepStrictEqual(yield* partsOf(alone), [[["Plan 1 – example.com", 3100, "17 of 31", 1700]]]);
      assert.deepStrictEqual(yield* partsOf(both), [
        [
          ["Plan 2 – example.com", 3100, "17 of 31", 1700],
          ["Plan 2 – example.com", 3100, "28 of 28", 3100],
        ],
      ]);
      assert.deepStrictEqual(yield* partsOf(whole), [[]], "the price of a month needs no words");
    }),
  );

  test.effect("by what is left of the old plan and of the new one", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      const big = yield* World.addProduct({ prices: { monthly: 4000, annually: 40_000 } });
      yield* World.makeExchangeable(small, big);
      const service = yield* World.running(id, small);
      yield* World.setDay("2025-01-25");
      const { choices, quantity } = yield* World.serviceNow(service.id);
      const change = Effect.fnUntraced(function* (cycle: "annually" | "monthly") {
        const invoice = yield* World.onAccount(
          id,
          Upgrades.order(service.id, { productId: big, cycle, quantity, choices }),
        );
        return said(yield* view(id, yield* Effect.fromNullishOr(invoice?.id)));
      });
      assert.deepStrictEqual(yield* change("monthly"), [
        [
          ["Plan 2", 4000, "21 of 31", 2710],
          ["Plan 1, unused days", 1000, "21 of 31", -677],
        ],
      ]);
      assert.deepStrictEqual(yield* change("annually"), [
        [
          ["Plan 2", 40_000, "365 of 365", 40_000],
          ["Plan 1, unused days", 1000, "21 of 31", -677],
        ],
      ]);
    }),
  );

  test.effect("for each line alone, and for none that stands for several", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const values = { billingDay: 1, quantities: "several" as const, requireDomain: false };
      const plan = yield* World.addProduct({ prices: { monthly: 3100 }, values });
      yield* World.setRules({ groupLines: false });
      const two = { products: [{ ...World.cartProduct(plan), quantity: 2, domain: null }] };
      const parts = Effect.fnUntraced(function* () {
        const { invoice } = yield* World.order(id, two);
        return said(yield* view(id, invoice.id));
      });
      assert.lengthOf((yield* parts()).flat(), 2);
      yield* World.setRules({ groupLines: true });
      assert.deepStrictEqual(yield* parts(), [[]]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("An invoice without taxes because of the number of its buyer", (test) => {
  test.effect("says what the authority answered about it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyAddress: addressIn("DE"), companyTaxId: "DE111111111", taxes: true });
      yield* operation(
        TaxRules.add({
          name: { en: "VAT" },
          level: 1,
          country: CountryCode.make("AT"),
          area: null,
          source: { _tag: "Fixed", rate: Rate.Rate.make(20_000) },
        }),
      );
      yield* Modules.saveAuthority({ name: "vies", enabled: true, settings: {} });
      yield* World.Outside.use(({ taxIds }) => Ref.set(taxIds, HashSet.make("ATU12345678")));
      const { id } = yield* World.addCustomer("Ada", { address: addressIn("AT") });
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const bought = Effect.fnUntraced(function* () {
        const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
        return yield* view(id, invoice.id);
      });
      assert.isNull((yield* bought()).taxIdCheck);
      yield* operation(Writer.use((writer) => writer.update(tables.customers).set({ taxId: "ATU12345678" })));
      yield* TaxIds.checkNow(id);
      const free = yield* bought();
      assert.strictEqual(free.total.amount, 1000);
      World.isWith(free.taxIdCheck ?? undefined, { number: "ATU12345678", isValid: true, name: "Ada Ltd" });
    }),
  );
});
