import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, HashMap, Record, Ref, String, Struct } from "effect";

import { Amount, Positive } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { CountryCode, Slug } from "#domain/Text";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as Invoices from "#server/Invoices";
import * as Logs from "#server/Logs";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnInvoices from "#server/OwnInvoices";
import * as OwnServices from "#server/OwnServices";
import { type KnownArea, type KnownCountry, verifyArea } from "#server/Places";
import * as Reports from "#server/Reports";
import * as Store from "#server/Store";
import * as TaxRules from "#server/TaxRules";
import * as Upgrades from "#server/Upgrades";

import * as Desk from "../support/desk.ts";
import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

const addRule = (country: string, rate: number, name = { en: "VAT", de: "USt." }) => World.addTax(country, rate, name);

/** A shop in Germany whose prices contain the German tax. */
const germanShop = (rules: Parameters<typeof World.setRules>[0] = {}) =>
  Effect.andThen(
    World.setRules({ companyAddress: addressIn("DE"), taxes: true, taxInclusive: true, taxDomains: true, ...rules }),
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
      products: [{ ...World.cartProduct(product, "annually"), addons: [{ productId: addon, quantity: 1 }] }],
      domains: [World.cartDomain("example.com")],
    };
    const service = yield* World.running(id, product, cart, "annually");
    return { id, service, big };
  });

  test.effect("are charged without it to whoever pays none: when ordered, renewed, changed and late", () =>
    Effect.gen(function* () {
      yield* germanShop({
        lateFee: { after: 2, fee: { _tag: "Fixed", amount: 595 }, minimum: null },
        taxLateFees: true,
        // The domain is lost the day after it expires.
        lateRenewals: false,
      });
      const { id, service, big } = yield* bought("Ada", "AT");
      const [first] = yield* inquiry(ofAccount(id)(OwnInvoices.list({}))).pipe(Effect.map(Struct.get("entries")));
      assert(first !== undefined);
      World.isWith(yield* World.invoiceNow(first.id), { total: 12_008, tax1: 0, taxInclusive: false });

      const change = { productId: big, cycle: "annually", choices: [], quantity: 1 } as const;
      const { due, recurring } = yield* World.onAccount(id, Upgrades.quote(service.id, change));
      assert.deepStrictEqual([recurring, due], [World.dollars(20_000), World.dollars(10_000)]);

      yield* World.liveThrough("2026-01-05");
      const [renewal] = yield* World.unpaid(id);
      assert(renewal !== undefined);
      assert.deepStrictEqual(amountsOf(renewal), [10_000, 1000, 1008]);
      yield* World.liveThrough("2026-01-20");
      // The domain has expired in the meantime: a credit note takes it back, and the fee is charged without the tax.
      const later = yield* World.invoiceNow(renewal.id);
      assert.deepStrictEqual(amountsOf(later), [10_000, 1000, 1008, 500]);
      World.isWith(later, { payable: 11_500 });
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

      const services = yield* inquiry(ofAccount(id)(OwnServices.list({})));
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
  test.effect(
    "are rounded for each line if the operator wants that, also in a note that adds to the invoice later",
    () =>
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

        yield* World.setRules({ companyAddress: addressIn("DE"), taxes: true });
        const note = yield* World.onAccount(
          id,
          Billing.debit(invoice.id, {
            lines: [{ description: "Work", amount: Positive.make(13), taxable: true }],
            reason: "Forgotten",
            due: invoice.dueOn,
            notify: false,
          }),
        );
        const { read } = yield* Database;
        World.isWith(yield* known(read.query.corrections.findFirst({ where: { id: note } })), {
          subtotal: 13,
          tax1: 2,
        });
        World.isWith(yield* World.invoiceNow(invoice.id), { payable: 60 });
      }),
  );
});

const publish = (rates: Readonly<Record<string, number>>) =>
  World.Outside.use(({ rates: published }) =>
    Ref.set(
      published,
      HashMap.fromIterable(
        Array.map(Record.toEntries(rates), ([country, rate]) => [CountryCode.make(country), Rate.make(rate)] as const),
      ),
    ),
  );

const askedFor = World.Outside.use(({ calls }) =>
  Effect.map(Ref.get(calls), Array.filter(String.startsWith("rates "))),
);

/** The rules as "ES GC 0", with a star if they follow the published rate. */
const rules = Effect.map(
  inquiry(TaxRules.list),
  Array.map(
    ({ area, country, rate, source }) =>
      `${country}${area === null ? "" : ` ${area}`} ${rate}${source._tag === "Published" ? " *" : ""}`,
  ),
);

layer(World.layer, { buildPerTest: true })("The rates of the European Union", (test) => {
  const shop = Effect.gen(function* () {
    yield* World.setRules({ companyAddress: addressIn("DE"), taxes: true });
    yield* publish({ AT: 20_000, DE: 19_000, ES: 21_000 });
  });

  test.effect("make a rule for each state that has none, and none where the tax is not charged", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* addRule("DE", 7000);
      const { countries, name } = yield* inquiry(TaxRules.unionProposal);
      assert.lengthOf(countries, 26);
      assert.deepInclude(name, { en: "VAT", fr: "TVA" });
      yield* TaxRules.addUnion({ name, rateOf: null });
      const added = ["AT 20000 *", "DE 7000", "ES CE 0", "ES GC 0", "ES ML 0", "ES TF 0", "ES 21000 *"];
      assert.deepStrictEqual(yield* rules, added);
      yield* TaxRules.addUnion({ name, rateOf: null });
      assert.deepStrictEqual(yield* rules, added);
    }),
  );

  test.effect("are followed on the day on which they change, also by what is renewed on that day", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* TaxRules.addUnion({ name: { en: "VAT" }, rateOf: null });
      const { id } = yield* World.addCustomer("Ada", { address: addressIn("AT") });
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.running(id, product);
      yield* publish({ AT: 21_000, DE: 19_000, ES: 21_000 });
      yield* World.liveThrough("2025-02-10");
      const [renewal] = yield* World.unpaid(id);
      World.isWith(renewal, { tax1Rate: 21_000, total: 1210 });
      assert.include(yield* rules, "AT 21000 *");
      const { entries } = yield* inquiry(Logs.activities({}));
      assert.deepStrictEqual(
        Array.filter(
          Array.map(entries, ({ activity }) => activity),
          ({ _tag }) => _tag === "TaxRateChanged",
        ),
        [
          {
            _tag: "TaxRateChanged",
            country: CountryCode.make("AT"),
            before: Rate.make(20_000),
            rate: Rate.make(21_000),
          },
        ],
      );
    }),
  );

  test.effect("do not hold up the day if nobody tells them, and are asked for until someone does", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      yield* shop;
      yield* TaxRules.addUnion({ name: { en: "VAT" }, rateOf: null });
      yield* publish({ AT: 21_000, DE: 19_000, ES: 21_000 });
      yield* World.setDay("2025-01-16");
      yield* Ref.set(trouble, World.unreachable);
      assert.strictEqual(yield* World.dailyWork, 0);
      assert.include(yield* World.waiting, "taxRates");
      yield* Ref.set(trouble, undefined);
      yield* World.work;
      assert.include(yield* rules, "AT 21000 *");
    }),
  );

  test.effect("are asked for only if a rule follows them", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* addRule("AT", 10_000);
      yield* World.liveThrough("2025-01-16");
      assert.lengthOf(yield* askedFor, 0);
      const [rule] = yield* inquiry(TaxRules.list);
      assert(rule !== undefined);
      const following = { ...rule, source: { _tag: "Published", country: CountryCode.make("AT") } } as const;
      yield* TaxRules.edit(rule.id, following);
      assert.deepStrictEqual(yield* rules, ["AT 20000 *"]);
      // Nobody is asked again for what is kept up to date.
      yield* TaxRules.edit(rule.id, { ...following, name: { en: "USt." } });
      assert.lengthOf(yield* askedFor, 1);
      const none = { ...rule, source: { _tag: "Published", country: CountryCode.make("FR") } } as const;
      assert.strictEqual(yield* Desk.answerOf(TaxRules.edit(rule.id, none)), "tax_rate_not_published");
    }),
  );

  test.effect("that are missing for a state leave its rule alone, which staff see", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* TaxRules.addUnion({ name: { en: "VAT" }, rateOf: null });
      yield* publish({ DE: 19_000, ES: 22_000 });
      const failure = yield* Effect.flip(TaxRules.follow);
      World.isWith(failure, { _tag: "ModuleError", reason: "Refused" });
      assert.includeMembers([...(yield* rules)], ["AT 20000 *", "ES 22000 *"]);
    }),
  );

  test.effect("cannot be followed by a rule for an area, whoever writes it", () =>
    Effect.gen(function* () {
      const values = { level: 1 as const, name: { en: "VAT" }, rate: Rate.make(0), follows: CountryCode.make("ES") };
      const write = (place: { readonly country: KnownCountry | null; readonly area: KnownArea | null }) =>
        Effect.exit(operation(Writer.use((writer) => writer.insert(tables.taxRules).values({ ...values, ...place }))));
      assert.isTrue(Exit.isFailure(yield* write(yield* verifyArea({ country: CountryCode.make("ES"), area: "GC" }))));
      assert.isTrue(Exit.isSuccess(yield* write({ country: null, area: null })));
    }),
  );
});
