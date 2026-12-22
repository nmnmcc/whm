/** The ways to pay as customers see them, and payments that a way takes in another currency than the invoice. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Number, Option, Ref, Struct } from "effect";
import { Statement } from "effect/sql";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import type { WaySettings } from "#domain/Payments";
import { CurrencyCode } from "#domain/Text";
import { computer } from "#plugin/Testing";
import * as Billing from "#server/Billing";
import * as Books from "#server/Books";
import * as Currencies from "#server/Currencies";
import { Database } from "#server/database/Database";
import * as Invoices from "#server/Invoices";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Transactions from "#server/Transactions";
import * as Ways from "#server/Ways";

import * as World from "../support/world.ts";

const usual: WaySettings = { name: {}, position: 0, atOrder: true, convertsTo: null };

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

/** Stripe takes euros, at 0.9 for a dollar. */
const inEuros = Effect.gen(function* () {
  yield* operation(Currencies.add({ code: eur, decimals: 2, rate: 0.9 }));
  yield* operation(Ways.save("stripe", { ...usual, convertsTo: eur }));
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
      yield* Payments.saveGateway({
        name: "banktransfer",
        enabled: true,
        settings: { instructions: { en: "Send it." } },
      });
      assert.deepStrictEqual(yield* inquiry(Payments.available), ["banktransfer", "stripe"]);
      yield* operation(Ways.save("stripe", { ...usual, position: -1, name: { en: "Card", de: "Karte" } }));
      assert.deepStrictEqual(yield* inquiry(Payments.available), ["stripe", "banktransfer"]);
      const seen = yield* inquiry(Effect.flatMap(Payments.orderable, Payments.seen));
      assert.deepStrictEqual(
        Array.map(seen, ({ gateway, name, pay }) => ({ gateway, name, pay: pay.de })),
        [
          { gateway: "stripe", name: { en: "Card", de: "Karte" }, pay: "Mit Karte oder Bankkonto bezahlen" },
          { gateway: "banktransfer", name: {}, pay: "Per Überweisung bezahlen" },
        ],
      );
      yield* operation(Ways.save("banktransfer", { ...usual, atOrder: false }));
      assert.deepStrictEqual(yield* inquiry(Payments.orderable), ["stripe"]);
      // An invoice can still be paid by bank transfer.
      const { customerId, id } = yield* invoiced;
      const { ways } = yield* World.onAccount(customerId, Billing.view(id));
      assert.deepStrictEqual(Array.map(ways?.gateways ?? [], Struct.get("gateway")), ["stripe", "banktransfer"]);
    }),
  );

  test.effect("are written into the log when the operator changes them", () =>
    Effect.gen(function* () {
      yield* operation(Ways.save("stripe", { ...usual, position: 3 }));
      const { read } = yield* Database;
      const [logged] = yield* read.query.activities.findMany({ orderBy: { id: "desc" }, limit: 1 });
      assert.deepStrictEqual(logged?.activity, { _tag: "RecordSaved", record: "gateway", name: "Stripe" });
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
      yield* Payments.returned(id, "stripe", { session: "pay-1" });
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
      yield* Payments.returned(id, "stripe", { session: "pay-1" });
      const payment = yield* paymentOf(customerId);
      yield* Payments.refund(payment.id, {
        amount: Amount.Positive.make(500),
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
      yield* Payments.returned(id, "stripe", { session: "pay-1" });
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
      yield* Payments.returned(id, "stripe", { session: "pay-1" });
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
