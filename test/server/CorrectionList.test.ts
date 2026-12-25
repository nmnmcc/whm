/** The credit notes and debit notes of all customers, as staff look for them. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Stream, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { StaffCorrectionFilter } from "#domain/Corrections";
import type { AdminId, CustomerId, InvoiceId } from "#domain/Ids";
import { CurrencyCode } from "#domain/Text";
import * as Billing from "#server/Billing";
import * as CorrectionList from "#server/CorrectionList";
import * as Exports from "#server/Exports";
import * as Invoices from "#server/Invoices";
import { inquiry, known, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Rewriting from "#server/Rewriting";
import * as SavedViews from "#server/SavedViews";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const raise = (customerId: CustomerId, amount = 1000) =>
  World.onAccount(
    customerId,
    Invoices.raise({
      lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(amount), taxable: false }],
      due: World.begin,
      owed: true,
    }),
  );

const view = (id: InvoiceId) => inquiry(Billing.staffView(id));

const credit = (id: InvoiceId, amount: number, reason: string) =>
  Effect.gen(function* () {
    const lines = Array.map((yield* view(id)).lines, (line) => ({ id: line.id, amount: Amount.NotZero.make(amount) }));
    return yield* operation(Billing.withOwnerOf(id)(Billing.credit(id, { lines, reason, time: null, notify: false })));
  });

const debit = (id: InvoiceId, amount: number) =>
  operation(
    Billing.withOwnerOf(id)(
      Billing.debit(id, {
        lines: [{ description: "Travel", amount: Amount.Positive.make(amount), taxable: false }],
        reason: "Forgotten",
        due: World.begin,
        notify: false,
      }),
    ),
  );

const cancel = (id: InvoiceId) =>
  operation(Billing.withOwnerOf(id)(Billing.cancel(id, { time: null, reason: "Issued twice" })));

const found = (filter: StaffCorrectionFilter) =>
  Effect.map(inquiry(CorrectionList.list(filter)), ({ entries }) => entries);

const numbers = (filter: StaffCorrectionFilter) => Effect.map(found(filter), Array.map(Struct.get("number")));

const results = Effect.map(
  found({}),
  Array.map(({ number, result }) => [number, result._tag] as const),
);

layer(World.layer, { buildPerTest: true })("Credit notes and debit notes of all customers", (test) => {
  test.effect("say what became of each: of what was unpaid, of what was paid, and of what was added", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer();
      const partly = yield* raise(ada);
      yield* credit(partly.id, 400, "Too much");
      assert.deepStrictEqual(yield* results, [["CN-1", "Deducted"]]);

      // The rest is cancelled, which the first note had nothing to do with.
      yield* cancel(partly.id);
      assert.deepStrictEqual(yield* results, [
        ["CN-2", "Cancelled"],
        ["CN-1", "Deducted"],
      ]);

      const paid = yield* raise(ada);
      yield* World.pay(paid, "payment-1");
      yield* credit(paid.id, 300, "Late");
      const other = yield* raise(ada);
      yield* World.pay(other, "payment-2");
      const { payments } = yield* view(other.id);
      const payment = yield* known(Effect.succeed(payments[0]));
      yield* Payments.refund(payment.id, {
        amount: Amount.Positive.make(200),
        way: { _tag: "External", reference: "transfer-1" },
        reason: "",
        notify: false,
      });
      assert.deepStrictEqual((yield* results).slice(0, 2), [
        ["CN-4", "Refunded"],
        ["CN-3", "Credited"],
      ]);

      const more = yield* raise(ada);
      yield* debit(more.id, 500);
      assert.deepStrictEqual((yield* results)[0], ["DN-1", "Unpaid"]);
      yield* World.pay(more, "payment-3");
      const [added, ...rest] = yield* found({});
      World.isWith(added, { number: "DN-1", result: { _tag: "Paid" }, amount: World.dollars(500), admin: null });
      World.isWith(rest[0], { number: "CN-4", amount: World.dollars(-200) });
    }),
  );

  test.effect("name the invoice that took the place of another one", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer();
      const invoice = yield* raise(ada);
      yield* credit(invoice.id, 100, "Too much");
      const { lines } = yield* view(invoice.id);
      const line = yield* known(Effect.succeed(lines[0]));
      yield* World.onAccount(
        ada,
        Rewriting.replace(invoice.id, {
          due: World.begin,
          notes: "",
          reason: "Other name",
          lines: [{ id: line.id, description: "Work for Ada", amount: Amount.NotZero.make(900), taxable: false }],
        }),
      );
      const { replacedBy } = yield* view(invoice.id);
      const [last, first] = yield* found({});
      assert(replacedBy !== null);
      assert.deepStrictEqual(last?.result, { _tag: "Replaced", by: replacedBy });
      assert.deepStrictEqual(first?.result, { _tag: "Deducted" });
    }),
  );

  test.effect("are found by kind, words, year, issuer, currency and customer, and counted", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer();
      const { id: grace } = yield* World.addCustomer("Grace");
      const hedy: AdminId = yield* addAdmin("Hedy");
      const [first, second] = [yield* raise(ada), yield* raise(grace)];
      yield* credit(first.id, 400, "Too much").pipe(asAdmin(hedy));
      yield* debit(second.id, 500);

      assert.deepStrictEqual(yield* numbers({}), ["DN-1", "CN-1"]);
      assert.deepStrictEqual(yield* numbers({ kind: "debit_note" }), ["DN-1"]);
      assert.deepStrictEqual(yield* numbers({ search: "too MUCH" }), ["CN-1"]);
      assert.deepStrictEqual(yield* numbers({ search: "lovelace" }), ["CN-1"]);
      assert.deepStrictEqual(yield* numbers({ search: "INV-2" }), ["DN-1"]);
      assert.deepStrictEqual(yield* numbers({ year: "2025" }), ["DN-1", "CN-1"]);
      assert.deepStrictEqual(yield* numbers({ year: "2024" }), []);
      assert.deepStrictEqual(yield* numbers({ issuer: hedy }), ["CN-1"]);
      assert.deepStrictEqual(yield* numbers({ issuer: "system" }), ["DN-1"]);
      assert.deepStrictEqual(yield* numbers({ currency: CurrencyCode.make("USD") }), ["DN-1", "CN-1"]);
      assert.deepStrictEqual(yield* numbers({ currency: CurrencyCode.make("EUR") }), []);
      assert.deepStrictEqual(yield* numbers({ customerId: grace }), ["DN-1"]);
      const [, last] = yield* found({});
      assert.strictEqual(last?.admin, "Hedy");

      const issuers = [{ id: hedy, name: "Hedy" }];
      const all = { all: 2, credit_note: 1, debit_note: 1, years: ["2025"], issuers };
      assert.deepStrictEqual(yield* inquiry(CorrectionList.summary({})), all);
      assert.deepStrictEqual(yield* inquiry(CorrectionList.summary({ customerId: grace })), {
        ...all,
        all: 1,
        credit_note: 0,
        issuers: [],
      });

      const conditions = { _tag: "Corrections", filter: { issuer: hedy } } as const;
      assert.strictEqual(yield* inquiry(SavedViews.count(conditions)), 1);
      const reader = { language: "en", timeZone: null } as const;
      const { content } = yield* inquiry(Exports.ofCorrections({ kind: "credit_note" }, reader));
      const text = yield* content.pipe(Stream.decodeText, Stream.mkString);
      assert.include(text, "CN-1");
      assert.notInclude(text, "DN-1");
    }),
  );
});
