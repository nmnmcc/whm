import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Exit, HashSet, Option, Ref, String, Struct } from "effect";

import type { ProfileChange } from "#domain/Accounts";
import type { Address } from "#domain/Address";
import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { receivesAsUsual } from "#domain/Electronic";
import type { CustomerId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { CountryCode } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { invoicePdf } from "#server/documents/Documents";
import * as Holds from "#server/Holds";
import * as Invoices from "#server/Invoices";
import * as Modules from "#server/Modules";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, operation } from "#server/Operation";
import * as Store from "#server/Store";
import * as TaxIds from "#server/TaxIds";
import * as TaxRules from "#server/TaxRules";

import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

const address: Address = {
  country: CountryCode.make("AT"),
  area: "",
  locality: "Wien",
  district: "",
  postcode: "1010",
  sortingCode: "",
  lines: ["Ring 1"],
};

const addRule = (country: string, rate: number) =>
  operation(
    TaxRules.add({
      level: 1,
      name: { en: "VAT", de: "USt." },
      country: CountryCode.make(country),
      area: null,
      rate: Rate.make(rate),
      follows: false,
    }),
  );

/** A shop in Germany that adds taxes to its prices and asks VIES. */
const shop = Effect.gen(function* () {
  yield* World.setRules({ companyAddress: addressIn("DE"), companyTaxId: "DE 111 111 111", taxes: true });
  yield* addRule("DE", 19_000);
  yield* addRule("AT", 20_000);
  yield* Modules.saveAuthority({ name: "vies", enabled: true, settings: {} });
});

const knows = (...numbers: ReadonlyArray<string>) =>
  World.Outside.use(({ taxIds }) => Ref.set(taxIds, HashSet.fromIterable(numbers)));

/** What a customer sends who has entered `taxId`. */
const profile = (taxId: string): ProfileChange => ({
  name: "Ada",
  company: "Ada GmbH",
  address,
  phone: null,
  taxId,
  language: "de",
  timeZone: null,
  marketing: "none",
  receiving: receivesAsUsual,
});

const enter = (id: CustomerId, taxId: string) => World.onAccount(id, Accounts.changeProfile(profile(taxId)));

/** An Austrian company whose number is `taxId`, and which nobody has asked about yet. */
const company = Effect.fnUntraced(function* (taxId: string) {
  const { id } = yield* World.addCustomer("Ada", { address, language: "de" });
  yield* enter(id, taxId);
  return id;
});

const stateOf = (id: CustomerId) => Effect.map(World.onAccount(id, Accounts.view), Struct.get("taxIdState"));
const checksOf = (id: CustomerId) => Effect.map(World.onAccount(id, TaxIds.list({})), Struct.get("entries"));
const checked = World.Outside.use(({ calls }) =>
  Effect.map(
    Ref.get(calls),
    Array.filter((call) => String.startsWith("check ")(call)),
  ),
);

const billed = (id: CustomerId) =>
  World.onAccount(
    id,
    Invoices.raise({
      lines: [{ kind: "manual", description: "Work", amount: Amount.make(10_000), taxable: true }],
      due: CalendarDate.make("2025-02-01"),
    }),
  );

const failures = World.failures;

layer(World.layer, { buildPerTest: true })("The number of a company in another country", (test) => {
  test.effect("is asked about when it is entered, and once it is confirmed the company owes the tax itself", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* knows("ATU12345678");
      const id = yield* company("atu 123 456 78");
      assert.strictEqual(yield* stateOf(id), "awaited");
      World.isWith(yield* billed(id), { tax1: 2000, total: 12_000, reverseCharge: false });

      yield* World.work;
      assert.strictEqual(yield* stateOf(id), "confirmed");
      const invoice = yield* billed(id);
      World.isWith(invoice, { tax1: 0, total: 10_000, reverseCharge: true });
      const { content } = yield* inquiry(invoicePdf(invoice.id));
      assert.include(new TextDecoder().decode(content), "Steuerschuldnerschaft des Leistungsempfängers");

      const [check, ...more] = yield* checksOf(id);
      assert.lengthOf(more, 0);
      World.isWith(check, { number: "ATU12345678", isValid: true, name: "Ada Ltd", reference: "DE111111111" });
      assert.strictEqual(yield* World.mailsOf("TaxIdUnknown"), 0);
    }),
  );

  test.effect("changes what its renewals cost, and a cart says as long as it is not confirmed", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* knows("ATU12345678");
      const { id } = yield* World.addCustomer("Ada", { address });
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.running(id, product);
      const quoted = inquiry(
        Store.quote(
          { products: [World.cartProduct(product)], domains: [], renewals: [], renewedServices: [], promotion: null },
          { customerId: id, language: "en" },
        ),
      );
      World.isWith(yield* quoted, { taxId: null, total: 1200 });
      yield* enter(id, "ATU12345678");
      World.isWith(yield* quoted, { taxId: { state: "awaited", name: "", address: null }, total: 1200 });
      yield* World.work;
      World.isWith(yield* quoted, { taxId: { state: "confirmed", name: "", address: null }, total: 1000 });
      yield* World.liveThrough("2025-02-10");
      const [renewal] = yield* World.unpaid(id);
      World.isWith(renewal, { total: 1000, reverseCharge: true });
    }),
  );

  test.effect("is charged taxes if nobody knows it, and the company is told once", () =>
    Effect.gen(function* () {
      yield* shop;
      const id = yield* company("ATU99999999");
      yield* World.work;
      assert.strictEqual(yield* stateOf(id), "unknown");
      World.isWith(yield* billed(id), { tax1: 2000, reverseCharge: false });
      yield* enter(id, "ATU99999999");
      yield* World.work;
      assert.lengthOf(yield* checksOf(id), 2);
      assert.strictEqual(yield* World.mailsOf("TaxIdUnknown"), 1);
    }),
  );

  test.effect("is not confirmed by the answer about another one that was there before", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* knows("ATU12345678");
      const id = yield* company("ATU12345678");
      yield* World.onAccount(
        id,
        Writer.use((writer) => writer.update(tables.customers).set({ taxId: "ATU99999999" })),
      );
      yield* World.work;
      assert.lengthOf(yield* checksOf(id), 0);

      yield* enter(id, "ATU12345678");
      yield* World.work;
      yield* enter(id, "ATU99999999");
      assert.strictEqual(yield* stateOf(id), "awaited");
      World.isWith(yield* billed(id), { reverseCharge: false });
    }),
  );

  test.effect("is asked about again after a month, and is taxed again if it has ended", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* knows("ATU12345678");
      const id = yield* company("ATU12345678");
      yield* World.work;
      yield* World.liveThrough("2025-02-01");
      assert.lengthOf(yield* checked, 1);

      yield* knows();
      yield* World.liveThrough("2025-02-20");
      assert.lengthOf(yield* checked, 2);
      assert.strictEqual(yield* stateOf(id), "unknown");
      World.isWith(yield* billed(id), { tax1: 2000 });
      assert.strictEqual(yield* World.mailsOf("TaxIdUnknown"), 1);

      yield* World.liveThrough("2025-03-25");
      assert.lengthOf(yield* checked, 3);
      assert.strictEqual(yield* World.mailsOf("TaxIdUnknown"), 1);
    }),
  );

  test.effect("is taxed while the authority does not answer, which staff see in the end", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      yield* shop;
      yield* knows("ATU12345678");
      const id = yield* company("ATU12345678");
      yield* Ref.set(trouble, World.unreachable);
      const job = { _tag: "TaxId", customerId: id, number: "ATU12345678" } as const;
      assert.isTrue(Exit.isFailure(yield* Effect.exit(World.handle(job, 1))));
      assert.isTrue(Exit.isSuccess(yield* Effect.exit(World.handle(job, 8))));
      const [failure] = yield* failures;
      World.isWith(failure, { job, subject: "ATU12345678" });
      assert.strictEqual(yield* stateOf(id), "awaited");
      World.isWith(yield* billed(id), { tax1: 2000 });

      yield* Ref.set(trouble, undefined);
      yield* World.liveThrough("2025-01-16");
      assert.strictEqual(yield* stateOf(id), "confirmed");
    }),
  );

  test.effect("is asked about by the daily work, though not further if the authority lets nobody in", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      yield* World.setRules({ companyAddress: addressIn("DE"), taxes: true });
      yield* knows("ATU12345678", "ATU12345679");
      const ids = yield* Effect.all([company("ATU12345678"), company("ATU12345679")]);
      assert.deepStrictEqual(yield* World.waiting, []);
      assert.deepStrictEqual(yield* Effect.forEach(ids, stateOf), [null, null]);

      yield* Modules.saveAuthority({ name: "vies", enabled: true, settings: {} });
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "Go away." }));
      const job = { _tag: "TaxIds", authority: "vies" } as const;
      yield* World.handle(job, 1);
      assert.lengthOf(yield* Database.use(({ read }) => read.query.moduleLogs.findMany()), 1);
      const [failure] = yield* failures;
      World.isWith(failure, { job, subject: "VIES" });

      yield* Ref.set(trouble, undefined);
      yield* World.liveThrough("2025-01-16");
      assert.deepStrictEqual(yield* Effect.forEach(ids, stateOf), ["confirmed", "confirmed"]);
    }),
  );

  test.effect("is asked about at the authority that knows its prefix, if a plugin brings one", () =>
    Effect.gen(function* () {
      const asked = yield* Effect.forEach(["DE", "EL", "XI", "GB", "US"], Modules.authorityFor);
      assert.deepStrictEqual(asked, Array.map(["vies", "vies", "vies", "hmrc", null], Option.fromNullishOr));
    }),
  );

  test.effect("can be asked about by staff at any time, if there is someone to ask", () =>
    Effect.gen(function* () {
      yield* shop;
      const id = yield* company("ATU12345678");
      yield* World.work;
      yield* knows("ATU12345678");
      yield* TaxIds.checkNow(id);
      assert.strictEqual(yield* stateOf(id), "confirmed");
      yield* enter(id, "GB999999973");
      World.isWith(yield* Effect.flip(TaxIds.checkNow(id)), { _tag: "Refused", rule: "module_unavailable" });
      assert.isNull(yield* stateOf(id));
    }),
  );

  test.effect("is not asked about without end, however often it is changed", () =>
    Effect.gen(function* () {
      yield* shop;
      const id = yield* company("");
      yield* Effect.forEach(Array.range(10, 29), (end) => enter(id, `ATU123456${end}`), { discard: true });
      yield* World.work;
      assert.isAtMost((yield* checked).length, 10);
      assert.lengthOf(yield* World.waiting, 0);
    }),
  );
});

/** The invoices of an account, the first one first. */
const allOf = (customerId: CustomerId) =>
  Database.use(({ read }) =>
    read.query.invoices.findMany({
      where: { customerId },
      with: { corrections: true, items: true },
      orderBy: { id: "asc" },
    }),
  );

layer(World.layer, { buildPerTest: true })("An invoice with taxes, written while the number was awaited", (test) => {
  test.effect("is issued again without them once it is confirmed, and what was paid for them is credit", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* knows("ATU12345678");
      const id = yield* company("ATU12345678");
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice, order } = yield* World.order(id, { products: [World.cartProduct(product)] });
      World.isWith(invoice, { total: 1200, status: "unpaid" });
      yield* World.pay(invoice, "one");
      yield* World.work;

      const [old, now, ...more] = yield* allOf(id);
      assert.lengthOf(more, 0);
      World.isWith(old, { status: "refunded", total: 1200, replacedById: now?.id });
      assert.deepStrictEqual(Array.map(old?.corrections ?? [], Struct.pick(["kind", "total", "tax1", "reason"])), [
        {
          kind: "credit_note",
          total: 1200,
          tax1: 200,
          reason: "USt-IdNr. bestätigt, Steuerschuldnerschaft des Leistungsempfängers",
        },
      ]);
      World.isWith(now, { status: "paid", total: 1000, tax1: 0, reverseCharge: true });
      assert.strictEqual(yield* World.creditOf(id), 200);

      // What was ordered goes on as if nothing had happened.
      const { read } = yield* Database;
      World.isWith(yield* read.query.orders.findFirst({ where: { id: order.id } }), {
        invoiceId: now?.id,
        status: "active",
      });
      const services = yield* read.query.services.findMany();
      assert.deepStrictEqual(Array.map(services, Struct.pick(["status", "nextDue"])), [
        { status: "active", nextDue: CalendarDate.make("2025-02-15") },
      ]);
      const created = yield* World.Outside.use(({ calls }) => Ref.get(calls));
      assert.lengthOf(Array.filter(created, String.startsWith("create ")), 1);

      // An answer counts only once.
      yield* TaxIds.checkNow(id);
      assert.lengthOf(yield* allOf(id), 2);
    }),
  );

  test.effect("is owed without them if it was not paid yet", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* knows("ATU12345678");
      const id = yield* company("ATU12345678");
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { order } = yield* World.order(id, { products: [World.cartProduct(product)] });
      yield* World.work;
      const [old, now] = yield* allOf(id);
      World.isWith(old, { status: "cancelled", replacedById: now?.id });
      World.isWith(now, { status: "unpaid", total: 1000, reverseCharge: true, dueOn: old?.dueOn });
      assert.strictEqual(yield* World.creditOf(id), 0);
      const { read } = yield* Database;
      World.isWith(yield* read.query.orders.findFirst({ where: { id: order.id } }), {
        invoiceId: now?.id,
        status: "pending",
      });
    }),
  );

  test.effect("costs what the prices are without the taxes that they contain", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* World.setRules({ companyAddress: addressIn("DE"), taxes: true, taxInclusive: true });
      yield* knows("ATU12345678");
      const id = yield* company("ATU12345678");
      const product = yield* World.addProduct({ prices: { monthly: 1190 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(product)] });
      World.isWith(invoice, { total: 1190, subtotal: 992, tax1: 198 });
      yield* World.pay(invoice, "one");
      yield* World.work;
      const [, now] = yield* allOf(id);
      World.isWith(now, { status: "paid", total: 1000, reverseCharge: true });
      assert.strictEqual(yield* World.creditOf(id), 190);
    }),
  );

  test.effect("keeps them if the authority did not know the number at first, or nobody asked one", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyAddress: addressIn("DE"), taxes: true });
      yield* addRule("AT", 20_000);
      const early = yield* company("ATU12345678");
      yield* billed(early);
      yield* Modules.saveAuthority({ name: "vies", enabled: true, settings: {} });
      const unknown = yield* company("ATU12345679");
      yield* billed(unknown);
      yield* World.work;
      yield* knows("ATU12345678", "ATU12345679");
      yield* TaxIds.checkNow(early);
      yield* TaxIds.checkNow(unknown);
      assert.deepStrictEqual(yield* Effect.forEach([early, unknown], stateOf), ["confirmed", "confirmed"]);
      const all = yield* Effect.forEach([early, unknown], allOf);
      assert.deepStrictEqual(
        Array.map(Array.flatten(all), ({ status, total }) => [status, total]),
        [
          ["unpaid", 12_000],
          ["unpaid", 12_000],
        ],
      );
    }),
  );

  test.effect("keeps them if it was for another number, or the company has moved to the country of the shop", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* knows("ATU12345678", "ATU12345679");
      const other = yield* company("ATU12345678");
      yield* billed(other);
      yield* enter(other, "ATU12345679");
      const moved = yield* company("ATU12345678");
      yield* billed(moved);
      yield* World.onAccount(
        moved,
        Accounts.changeProfile({ ...profile("ATU12345678"), address: { ...address, ...addressIn("DE") } }),
      );
      yield* World.work;
      const all = yield* Effect.forEach([other, moved], allOf);
      assert.deepStrictEqual(
        Array.map(Array.flatten(all), ({ awaitsTaxId, status, total }) => [awaitsTaxId, status, total]),
        [
          [false, "unpaid", 12_000],
          [false, "unpaid", 12_000],
        ],
      );
    }),
  );

  test.effect("waits for the money that is on its way, and then gives back what was too much", () =>
    Effect.gen(function* () {
      yield* shop;
      yield* knows("ATU12345678");
      const id = yield* company("ATU12345678");
      const invoice = yield* billed(id);
      yield* World.onAccount(id, Holds.put(invoice.id, { _tag: "Payment", until: CalendarDate.make("2025-01-25") }));
      yield* World.work;
      assert.strictEqual(yield* stateOf(id), "confirmed");
      World.isWith((yield* allOf(id))[0], { status: "unpaid", total: 12_000 });
      yield* World.pay(invoice, "one");
      yield* World.liveThrough("2025-01-16");
      const [old, now] = yield* allOf(id);
      World.isWith(old, { status: "refunded", total: 12_000 });
      World.isWith(now, { status: "paid", total: 10_000 });
      assert.strictEqual(yield* World.creditOf(id), 2000);
      yield* World.liveThrough("2025-01-18");
      assert.lengthOf(yield* checked, 2);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("An invoice whose buyer owes the tax", (test) => {
  test.effect("has no tax, whoever writes it", () =>
    Effect.gen(function* () {
      yield* shop;
      const id = yield* company("");
      const { id: invoiceId } = yield* billed(id);
      const reversed = Writer.use((writer) =>
        writer.update(tables.invoices).set({ reverseCharge: true }).where(eq(tables.invoices.id, invoiceId)),
      );
      assert.isTrue(Exit.isFailure(yield* Effect.exit(operation(reversed))));
    }),
  );
});
