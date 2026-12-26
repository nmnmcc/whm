/** The ways to pay as customers see them, and payments that a way takes in another currency than the invoice. */
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Number, Option, Ref, Schema, Struct } from "effect";
import { Statement } from "effect/sql";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import { OwnAmount } from "#domain/OwnAmount";
import { usualWay, WaySettings } from "#domain/Payments";
import { CurrencyCode } from "#domain/Text";
import { computer } from "#plugin/Testing";
import * as Accounts from "#server/Accounts";
import * as Billing from "#server/Billing";
import * as Books from "#server/Books";
import * as Currencies from "#server/Currencies";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Store from "#server/Store";
import * as Transactions from "#server/Transactions";
import * as Ways from "#server/Ways";

import * as World from "../support/world.ts";

const eur = CurrencyCode.make("EUR");
const euros = (cents: number): Money => ({ amount: Amount.Amount.make(cents), currency: { code: eur, decimals: 2 } });

/** An invoice of ten dollars. */
const invoiced = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const id = yield* World.onAccount(
    customerId,
    Effect.gen(function* () {
      const line = { description: "Work", amount: Amount.Amount.make(1000), taxable: false };
      const draft = yield* Billing.write({ due: CalendarDate.make("2025-02-01"), notes: "", lines: [line] });
      yield* Invoices.publish(draft, false);
      return draft;
    }),
  );
  return { customerId, id };
});

const alsoByTransfer = Payments.saveGateway({ name: "banktransfer", enabled: true, settings: World.bankAccount });

/** The ways that a customer sees on an invoice, in their order. */
const offeredFor = (customerId: CustomerId, id: InvoiceId) =>
  Effect.map(World.onAccount(customerId, Billing.view(id)), ({ ways }) =>
    Array.map(ways?.gateways ?? [], Struct.get("gateway")),
  );

/** With what so much is charged by itself. */
const chargedBy = Effect.fnUntraced(function* (customerId: CustomerId, amount: number) {
  const charged = yield* inquiry(ofAccount(customerId)(Payments.charged));
  const kept = yield* inquiry(ofAccount(customerId)(Payments.methods));
  const ids = Array.map(charged(null, Amount.Amount.make(amount), null), Struct.get("id"));
  return Array.map(
    Array.filter(kept, ({ id }) => Array.contains(ids, id)),
    Struct.get("gateway"),
  );
});

/** What a customer reads before they order a plan. */
const quoteFor = Effect.fnUntraced(function* (customerId: CustomerId) {
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const cart = {
    products: [World.cartProduct(plan)],
    domains: [],
    renewals: [],
    renewedServices: [],
    promotion: null,
  };
  return yield* Store.quote(cart, { customerId, language: "en" });
});

/** Stripe takes euros, at 0.9 for a dollar. */
const inEuros = Effect.gen(function* () {
  yield* operation(Currencies.add({ code: eur, decimals: 2, rate: 0.9 }));
  yield* operation(Ways.save("stripe", { ...usualWay, convertsTo: eur }));
});

const paymentsOf = (customerId: CustomerId) =>
  Database.use(({ read }) => read.query.transactions.findMany({ where: { customerId }, orderBy: { id: "asc" } }));

/** The first money of a customer that moved. */
const paymentOf = (customerId: CustomerId) => known(Effect.map(paymentsOf(customerId), (all) => all[0]));

const invoiceOf = (id: InvoiceId) =>
  Database.use(({ read }) => known(read.query.invoices.findFirst({ where: { id } })));

/** How often an effect asks the database. */
const questionsOf = Effect.fnUntraced(function* <A, E, R>(effect: Effect.Effect<A, E, R>) {
  const count = yield* Ref.make(0);
  yield* Effect.provideService(effect, Statement.CurrentTransformer, (statement) =>
    Effect.as(Ref.update(count, Number.increment), statement),
  );
  return yield* Ref.get(count);
});

layer(World.layer, { buildPerTest: true })("Ways to pay", (test) => {
  test.effect("are found with two questions, however many the plugins bring", () =>
    Effect.gen(function* () {
      const names = Array.map(yield* Ways.list, Struct.get("gateway"));
      assert.isAbove(names.length, 2);
      assert.strictEqual(yield* questionsOf(Payments.available), 2);
    }),
  );

  test.effect("are offered in their order, under the names that the operator gave them", () =>
    Effect.gen(function* () {
      yield* alsoByTransfer;
      assert.deepStrictEqual(yield* inquiry(Payments.available), ["banktransfer", "stripe"]);
      yield* operation(Ways.save("stripe", { ...usualWay, name: { en: "Card", de: "Karte" } }));
      assert.deepStrictEqual(
        yield* inquiry(Payments.available),
        ["stripe", "banktransfer"],
        "what is decided is first",
      );
      yield* operation(Ways.arrange(["banktransfer", "stripe"]));
      assert.deepStrictEqual(yield* inquiry(Payments.available), ["banktransfer", "stripe"]);
      // One that is not named stays behind those that are.
      yield* operation(Ways.arrange(["stripe"]));
      const seen = yield* inquiry(Effect.flatMap(Payments.available, Payments.seen));
      assert.deepStrictEqual(
        Array.map(seen, ({ gateway, name, pay }) => ({ gateway, name, pay: pay.de })),
        [
          { gateway: "stripe", name: { en: "Card", de: "Karte" }, pay: "Mit Karte oder Bankkonto bezahlen" },
          { gateway: "banktransfer", name: {}, pay: "Per Überweisung bezahlen" },
        ],
      );
      const { read } = yield* Database;
      const [logged] = yield* read.query.activities.findMany({ orderBy: { id: "desc" }, limit: 1 });
      assert.deepStrictEqual(logged?.activity, { _tag: "RecordsArranged", record: "gateway" });
    }),
  );

  test.effect("are for orders, for invoices, or for both", () =>
    Effect.gen(function* () {
      yield* alsoByTransfer;
      yield* operation(Ways.save("stripe", { ...usualWay, atInvoice: false }));
      yield* operation(Ways.save("banktransfer", { ...usualWay, atOrder: false }));
      const { customerId, id } = yield* invoiced;
      const { ways } = yield* inquiry(quoteFor(customerId));
      assert.deepStrictEqual(Array.map(ways, Struct.get("gateway")), ["stripe"]);
      assert.deepStrictEqual(yield* offeredFor(customerId, id), ["banktransfer"]);
      const begin = Payments.checkout({ customerId, id }, "stripe", computer);
      World.isWith(yield* Effect.flip(begin), { _tag: "Refused", rule: "way_not_offered" });
      // One that was chosen for an invoice pays it all the same.
      yield* World.onAccount(customerId, Invoices.chooseWay(id, "stripe"));
      assert.deepStrictEqual(yield* offeredFor(customerId, id), ["stripe", "banktransfer"]);
      World.isWith(yield* begin, { _tag: "Redirect" });
    }),
  );

  test.effect("are written into the log when the operator changes them", () =>
    Effect.gen(function* () {
      yield* operation(Ways.save("stripe", { ...usualWay, atRenewal: false }));
      const { read } = yield* Database;
      const [logged] = yield* read.query.activities.findMany({ orderBy: { id: "desc" }, limit: 1 });
      assert.deepStrictEqual(logged?.activity, { _tag: "RecordSaved", record: "gateway", name: "Stripe" });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A way that does not take the money of everybody", (test) => {
  test.effect("is offered to some groups only, on every page and for what is kept", () =>
    Effect.gen(function* () {
      yield* alsoByTransfer;
      const { id: partners } = yield* World.addGroup("Partners", {});
      yield* operation(Ways.save("stripe", { ...usualWay, groups: [partners] }));
      const { customerId, id } = yield* invoiced;
      yield* World.addPayMethod(customerId);
      const tried = inquiry(ofAccount(customerId)(Ways.tried));
      const keepers = inquiry(ofAccount(customerId)(Payments.keepersFor("customer")));
      assert.deepStrictEqual((yield* tried).ways, [
        { gateway: "stripe", hindrance: "group" },
        { gateway: "banktransfer", hindrance: null },
      ]);
      assert.deepStrictEqual(yield* offeredFor(customerId, id), ["banktransfer"]);
      assert.deepStrictEqual((yield* keepers).gateways, []);
      assert.deepStrictEqual(yield* chargedBy(customerId, 1000), []);
      const [method] = yield* inquiry(ofAccount(customerId)(Payments.methods));
      assert.isFalse(method?.isUsable);
      const subject = { customerId, id };
      const { id: kept } = yield* known(Effect.succeed(method));
      const refused = { _tag: "Refused", rule: "way_not_offered" };
      World.isWith(yield* Effect.flip(Payments.checkout(subject, "stripe", computer)), refused);
      World.isWith(yield* Effect.flip(Payments.pay(subject, kept)), refused);
      const keep = Payments.beginKeeping(customerId, "stripe", { side: "customer" });
      World.isWith(yield* Effect.flip(keep), { _tag: "Refused", rule: "gateway_disabled" });

      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.customers).set({ groupId: partners }).where(eq(tables.customers.id, customerId)),
        ),
      );
      assert.deepStrictEqual(yield* offeredFor(customerId, id), ["stripe", "banktransfer"]);
      assert.deepStrictEqual((yield* keepers).gateways, ["stripe"]);
      assert.deepStrictEqual(yield* chargedBy(customerId, 1000), ["stripe"]);
      // The way would be for everybody if the group were gone.
      const removed = yield* Effect.flip(operation(Accounts.removeGroup(partners)));
      World.isWith(removed, { _tag: "Refused", rule: "in_use" });
    }),
  );

  test.effect("is offered in some currencies only", () =>
    Effect.gen(function* () {
      yield* operation(Currencies.add({ code: eur, decimals: 2, rate: 0.9 }));
      yield* operation(Ways.save("stripe", { ...usualWay, currencies: [eur] }));
      const { customerId, id } = yield* invoiced;
      assert.deepStrictEqual(yield* offeredFor(customerId, id), []);
      const begin = Payments.checkout({ customerId, id }, "stripe", computer);
      World.isWith(yield* Effect.flip(begin), { _tag: "Refused", rule: "gateway_currency" });
      const { id: european } = yield* World.addCustomer("Miriam", { currency: eur });
      const { customer, ...tried } = yield* inquiry(ofAccount(european)(Ways.tried));
      assert.deepStrictEqual(customer, { id: european, name: "Miriam" });
      assert.deepStrictEqual(tried, { currency: eur, ways: [{ gateway: "stripe", hindrance: null }] });
      World.isWith(yield* Effect.flip(operation(Currencies.remove(eur))), { _tag: "Refused", rule: "in_use" });
    }),
  );

  test.effect("takes amounts between two limits, at the rate of the moment, also from what is kept", () =>
    Effect.gen(function* () {
      yield* operation(Currencies.add({ code: eur, decimals: 2, rate: 0.9 }));
      const limits = { minimum: OwnAmount.make(1000), maximum: OwnAmount.make(2000) };
      yield* operation(Ways.save("stripe", { ...usualWay, ...limits }));
      const taking = Effect.fnUntraced(function* (currency: CurrencyCode, amount: number) {
        const payer = { currency, groupId: null };
        const ways = Ways.taking(yield* inquiry(Ways.inUse), payer, Amount.Amount.make(amount));
        return Array.isReadonlyArrayNonEmpty(ways);
      });
      const inDollars = yield* Effect.forEach([999, 1000, 2000, 2001, 0], (amount) => taking(World.usd, amount));
      assert.deepStrictEqual(inDollars, [false, true, true, false, true], "an unknown amount is no reason against it");
      const inOthers = yield* Effect.forEach([899, 900, 1800, 1801], (amount) => taking(eur, amount));
      assert.deepStrictEqual(inOthers, [false, true, true, false]);

      const { customerId, id } = yield* invoiced;
      yield* World.addPayMethod(customerId);
      assert.deepStrictEqual(yield* offeredFor(customerId, id), ["stripe"]);
      assert.deepStrictEqual(yield* chargedBy(customerId, 1000), ["stripe"]);
      assert.deepStrictEqual(yield* chargedBy(customerId, 2001), []);
      yield* operation(Ways.save("stripe", { ...usualWay, minimum: OwnAmount.make(1001) }));
      assert.deepStrictEqual(yield* offeredFor(customerId, id), []);
      const begin = Payments.checkout({ customerId, id }, "stripe", computer);
      World.isWith(yield* Effect.flip(begin), { _tag: "Refused", rule: "way_not_offered" });

      // The limits stay what they are worth when the operator thinks in another currency.
      yield* operation(Ways.save("stripe", { ...usualWay, ...limits }));
      yield* operation(Currencies.makeStandard(eur));
      World.isWith(yield* Ways.of("stripe"), { minimum: 900, maximum: 1800 });
    }),
  );

  test.effect("has no maximum below its minimum", () =>
    Effect.gen(function* () {
      const decode = Schema.decodeUnknownEffect(WaySettings);
      yield* decode({ ...usualWay, minimum: 5, maximum: 5 });
      const wrong = yield* Effect.flip(decode({ ...usualWay, minimum: 5, maximum: 4 }));
      assert.include(wrong.message, "a maximum that is not less than the minimum");
    }),
  );

  test.effect("binds nobody whom the operator holds to the way that was chosen", () =>
    Effect.gen(function* () {
      yield* alsoByTransfer;
      yield* World.setRules({ gatewayChoice: false });
      const { customerId, id } = yield* invoiced;
      yield* World.onAccount(customerId, Invoices.chooseWay(id, "stripe"));
      assert.deepStrictEqual(yield* offeredFor(customerId, id), ["stripe"]);
      yield* operation(Ways.save("stripe", { ...usualWay, minimum: OwnAmount.make(5000) }));
      assert.deepStrictEqual(yield* offeredFor(customerId, id), ["banktransfer"]);
    }),
  );

  test.effect("keeps what was left with it for payments by hand if it does not charge by itself", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      yield* World.addPayMethod(customerId);
      yield* operation(Ways.save("stripe", { ...usualWay, atRenewal: false }));
      assert.deepStrictEqual(yield* chargedBy(customerId, 1000), []);
      const [method] = yield* inquiry(ofAccount(customerId)(Payments.methods));
      const { id: kept, isUsable } = yield* known(Effect.succeed(method));
      assert.isTrue(isUsable);
      assert.isTrue(yield* Payments.pay({ customerId, id }, kept));
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A way that takes another currency", (test) => {
  test.effect("asks for the amount in it at the rate of the moment, which holds for what the customer was shown", () =>
    Effect.gen(function* () {
      yield* inEuros;
      const { customerId, id } = yield* invoiced;
      yield* Payments.checkout({ customerId, id }, "stripe", computer);
      // The rate changes, but the customer pays what they were shown.
      yield* operation(Currencies.edit(eur, { decimals: 2, rate: 0.95 }));
      yield* Payments.returned({ id }, "stripe", { session: "pay-1" });
      const [payment, ...others] = yield* paymentsOf(customerId);
      World.isWith(payment, { amount: 1000, takenAmount: 900, takenCurrency: eur, rate: 0.9 });
      assert.lengthOf(others, 0);
      World.isWith(yield* invoiceOf(id), { status: "paid" });
    }),
  );

  test.effect("books what was taken as what it settles in the currency of the invoice, with its fee", () =>
    Effect.gen(function* () {
      yield* inEuros;
      const { customerId, id } = yield* invoiced;
      yield* Payments.checkout({ customerId, id }, "stripe", computer);
      // Half of what was asked for settles half of the invoice.
      yield* World.tell({
        _tag: "Paid",
        payableId: id,
        reference: "pi_1",
        amount: euros(450),
        fee: euros(30),
        kept: null,
      });
      const payment = yield* paymentOf(customerId);
      World.isWith(payment, { amount: 500, fee: 33, takenAmount: 450, rate: 0.9 });
      World.isWith(yield* invoiceOf(id), { status: "unpaid" });

      const view = yield* inquiry(Transactions.view(payment.id));
      assert.deepStrictEqual(view.taken, { amount: euros(450), rate: 0.9 });
    }),
  );

  test.effect("is refused in a currency that nobody asked for", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      yield* World.tell({ _tag: "Paid", payableId: id, reference: "pi_1", amount: euros(900), fee: null, kept: null });
      assert.lengthOf(yield* paymentsOf(customerId), 0);
    }),
  );

  test.effect("pays back in the currency that it took, in the same share", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      yield* inEuros;
      const { customerId, id } = yield* invoiced;
      yield* Payments.checkout({ customerId, id }, "stripe", computer);
      yield* Payments.returned({ id }, "stripe", { session: "pay-1" });
      const payment = yield* paymentOf(customerId);
      yield* Payments.refund(payment.id, {
        amount: Amount.Amount.make(500),
        way: { _tag: "Gateway" },
        reason: "",
        notify: false,
      });
      assert.include(yield* Ref.get(calls), "refund pay-1");
      const [, back] = yield* paymentsOf(customerId);
      World.isWith(back, { amount: -500, takenAmount: -450, takenCurrency: eur, rate: 0.9 });

      // The provider tells of the rest, which is all that is left of the payment.
      yield* World.tell({ _tag: "Refunded", payment: "pay-1", reference: "re_2", amount: euros(450) });
      const [, , rest] = yield* paymentsOf(customerId);
      World.isWith(rest, { amount: -500, takenAmount: -450 });
    }),
  );

  test.effect("is taken back by a dispute in the same share", () =>
    Effect.gen(function* () {
      yield* inEuros;
      const { customerId, id } = yield* invoiced;
      yield* Payments.checkout({ customerId, id }, "stripe", computer);
      yield* Payments.returned({ id }, "stripe", { session: "pay-1" });
      yield* World.tell({
        _tag: "Disputed",
        payment: "pay-1",
        reference: "du_1",
        amount: euros(900),
        reason: "fraudulent",
        state: "lost",
        dueBy: DateTime.makeUnsafe("2025-01-22T12:00:00Z"),
        fee: euros(1350),
        takesBack: true,
      });
      const { read } = yield* Database;
      World.isWith(yield* known(read.query.disputes.findFirst({ where: { customerId } })), { amount: 1000 });
      const [, struck] = yield* paymentsOf(customerId);
      World.isWith(struck, { amount: -1000, fee: 1500, takenAmount: -900, takenCurrency: eur });
    }),
  );

  test.effect("stands on the statement beside what it settled", () =>
    Effect.gen(function* () {
      yield* inEuros;
      const { customerId, id } = yield* invoiced;
      yield* Payments.checkout({ customerId, id }, "stripe", computer);
      yield* Payments.returned({ id }, "stripe", { session: "pay-1" });
      const { lines } = yield* inquiry(
        ofAccount(customerId)(
          Books.statement({ from: CalendarDate.make("2000-01-01"), until: CalendarDate.make("2099-12-31") }),
        ),
      );
      const { number } = yield* invoiceOf(id);
      const paid = Array.findFirst(lines, ({ change }) => change._tag === "Paid");
      assert.deepStrictEqual(Option.getOrUndefined(paid)?.change, {
        _tag: "Paid",
        invoices: [{ invoiceId: id, invoice: number ?? "" }],
        taken: { amount: euros(900), rate: 0.9 },
      });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A provider that takes only some currencies", (test) => {
  const inEurosOnly = World.stripeWith({ currencies: [eur] });

  test.effect("is offered for an invoice in another one only if its way converts into one that it takes", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      const offered = Effect.map(World.onAccount(customerId, Billing.view(id)), ({ ways }) =>
        Array.map(ways?.gateways ?? [], Struct.get("gateway")),
      );
      assert.deepStrictEqual(yield* inEurosOnly(offered), []);
      yield* inEuros;
      assert.deepStrictEqual(yield* inEurosOnly(offered), ["stripe"]);
    }),
  );

  test.effect("begins no payment in another one", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      const begin = inEurosOnly(Payments.checkout({ customerId, id }, "stripe", computer));
      World.isWith(yield* Effect.flip(begin), { _tag: "Refused", rule: "gateway_currency" });
      yield* inEuros;
      World.isWith(yield* begin, { _tag: "Redirect" });
    }),
  );
});
