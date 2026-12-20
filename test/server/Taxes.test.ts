import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import type { Address } from "#domain/Address";
import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { CountryCode, Slug } from "#domain/Text";
import * as Billing from "#server/Billing";
import * as Domains from "#server/Domains";
import * as Invoices from "#server/Invoices";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Reports from "#server/Reports";
import * as Services from "#server/Services";
import * as Store from "#server/Store";
import * as TaxRules from "#server/TaxRules";
import * as Upgrades from "#server/Upgrades";

import * as World from "../support/world.ts";

const addressIn = (country: string): Address => ({
  country: CountryCode.make(country),
  area: "",
  locality: "Town",
  district: "",
  postcode: "1010",
  sortingCode: "",
  lines: ["Main street 1"],
});

const addRule = (country: string, rate: number, name = { en: "VAT", de: "USt." }) =>
  operation(TaxRules.add({ level: 1, name, country: CountryCode.make(country), area: null, rate: Rate.make(rate) }));

/** A shop in Germany whose prices contain the German tax. */
const germanShop = (rules: Parameters<typeof World.setRules>[0] = {}) =>
  Effect.andThen(
    World.setRules({ companyCountry: "DE", taxes: true, taxInclusive: true, taxDomains: true, ...rules }),
    addRule("DE", 19_000),
  );

const amountsOf = ({ items }: { readonly items: ReadonlyArray<{ readonly amount: number }> }) =>
  Array.map(items, Struct.get("amount"));

layer(World.layer, { buildPerTest: true })("Prices that contain the tax of the operator's country", (test) => {
  /** A customer with a service, an add-on and a domain for a year. */
  const bought = Effect.fnUntraced(function* (name: string, country: string) {
    const { id } = yield* World.addCustomer(name, { address: addressIn(country) });
    const product = yield* World.addProduct({ prices: { annually: 11_900 } });
    const big = yield* World.addProduct({ prices: { annually: 23_800 } });
    yield* World.makeExchangeable(product, big);
    const addon = yield* World.addAddon(product, 1190, 0, "annually");
    const cart = {
      products: [{ ...World.cartProduct(product, "annually"), addons: [addon] }],
      domains: [World.cartDomain("example.com")],
    };
    const service = yield* World.running(id, product, cart, "annually");
    return { id, service, big };
  });

  test.effect("are charged without it to whoever pays none: when ordered, renewed, changed and late", () =>
    Effect.gen(function* () {
      yield* germanShop({ lateFee: { after: 2, fee: { _tag: "Fixed", amount: 595 } }, taxLateFees: true });
      const { id, service, big } = yield* bought("Ada", "AT");
      const [first] = yield* inquiry(ofAccount(id)(Billing.list({}))).pipe(Effect.map(Struct.get("entries")));
      assert(first !== undefined);
      World.isWith(yield* World.invoiceNow(first.id), { total: 12_008, tax1: 0, taxInclusive: false });

      const change = { productId: big, cycle: "annually", choices: [] } as const;
      const { due, recurring } = yield* World.onAccount(id, Upgrades.quote(service.id, change));
      assert.deepStrictEqual([recurring, due], [World.dollars(20_000), World.dollars(10_000)]);

      yield* World.liveThrough("2026-01-05");
      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      assert.deepStrictEqual(amountsOf(renewal), [10_000, 1000, 1008]);
      yield* World.liveThrough("2026-01-20");
      // The domain has expired in the meantime, and is not asked for any more.
      assert.deepStrictEqual(amountsOf(yield* World.invoiceNow(renewal.id)), [10_000, 1000, 500]);
    }),
  );

  test.effect("are shown to each as they will be charged, and to a visitor as they are in the list", () =>
    Effect.gen(function* () {
      yield* germanShop();
      const { id } = yield* bought("Ada", "AT");
      const shown = Effect.fnUntraced(function* (customerId: CustomerId | null) {
        const { offers } = yield* inquiry(Store.product(Slug.make("plan-1"), { customerId, language: "en" }));
        return offers[0].price;
      });
      const german = yield* World.addCustomer("Grete", { address: addressIn("DE") });
      const somewhere = yield* World.addCustomer("Nemo");
      const exempt = yield* World.addCustomer("Red Cross", { address: addressIn("DE"), taxExempt: true });
      assert.deepStrictEqual<ReadonlyArray<number>>(
        yield* Effect.forEach([id, german.id, somewhere.id, exempt.id, null], shown),
        [10_000, 11_900, 11_900, 10_000, 11_900],
      );

      const services = yield* inquiry(ofAccount(id)(Services.list({})));
      const domains = yield* inquiry(ofAccount(id)(Domains.list({})));
      assert.deepStrictEqual(
        Array.map([...services.entries, ...domains.entries], ({ recurring }) => recurring),
        [World.dollars(10_000), World.dollars(1008)],
      );
      const { rows } = yield* inquiry(Reports.view("recurring", {}));
      assert.sameDeepMembers(
        Array.map(rows, (cells) => cells[4]),
        Array.map([833, 83, 84], (amount) => ({ _tag: "Money" as const, value: World.dollars(amount) })),
      );
    }),
  );

  test.effect("leave alone what staff write by hand", () =>
    Effect.gen(function* () {
      yield* germanShop();
      const written = Effect.fnUntraced(function* (country: string) {
        const { id } = yield* World.addCustomer(country, { address: addressIn(country) });
        const line = { description: "Work", amount: Amount.make(11_900), taxable: true };
        const invoice = yield* World.onAccount(
          id,
          Invoices.raise({ lines: [{ kind: "manual", ...line }], due: CalendarDate.make("2025-02-01") }),
        );
        return [invoice.subtotal, invoice.tax1, invoice.total];
      });
      assert.deepStrictEqual<unknown>(yield* written("AT"), [11_900, 0, 11_900]);
      assert.deepStrictEqual<unknown>(yield* written("DE"), [10_000, 1900, 11_900]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Taxes", (test) => {
  test.effect("are rounded for each line if the operator wants that, also when the invoice changes later", () =>
    Effect.gen(function* () {
      yield* germanShop({ taxInclusive: false, taxPerLine: true });
      const { id } = yield* World.addCustomer("Ada", { address: addressIn("DE") });
      const line = { kind: "manual", description: "Work", amount: Amount.make(13), taxable: true } as const;
      const invoice = yield* World.onAccount(
        id,
        Invoices.raise({ lines: [line, line, line], due: CalendarDate.make("2025-02-01") }),
      );
      // Three times 2.47 cents.
      World.isWith(invoice, { subtotal: 39, tax1: 6, total: 45 });

      yield* World.setRules({ companyCountry: "DE", taxes: true });
      yield* World.onAccount(
        id,
        Invoices.edit({
          id: invoice.id,
          due: invoice.dueOn,
          notes: "",
          lines: Array.map([13, 13, 13, 13], (amount, index) => ({
            description: "Work",
            amount: Amount.make(amount),
            taxable: true,
            id: invoice.items[index]?.id,
          })),
        }),
      );
      World.isWith(yield* World.invoiceNow(invoice.id), { subtotal: 52, tax1: 8 });
    }),
  );
});
