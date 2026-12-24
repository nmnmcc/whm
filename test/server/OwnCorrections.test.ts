import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Stream, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import {
  OwnCorrectionEntry,
  type OwnCorrectionFilter,
  OwnCorrectionSummary,
  OwnCorrectionView,
} from "#domain/Corrections";
import type { CorrectionId, CustomerId, InvoiceId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import * as Billing from "#server/Billing";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnCorrections from "#server/OwnCorrections";
import * as Payments from "#server/Payments";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Refuses what has more in it than its schema tells. */
const exact = { onExcessProperty: "error" } as const;

const cents = (amount: number) => Amount.Amount.make(amount);

const raise = (customerId: CustomerId, amounts: ReadonlyArray<number>) =>
  World.onAccount(
    customerId,
    Invoices.raise({
      lines: Array.map(amounts, (amount) => ({
        kind: "manual",
        description: `Work for ${amount}`,
        amount: cents(amount),
        taxable: true,
      })),
      due: World.begin,
      owed: true,
    }),
  );

/** Takes back a part of the first line of an invoice. */
const credit = (id: InvoiceId, amount: number, reason = "Not delivered") =>
  Effect.gen(function* () {
    const { lines } = yield* inquiry(Billing.staffView(id));
    const line = yield* known(Effect.succeed(lines[0]));
    return yield* operation(
      Billing.withOwnerOf(id)(
        Billing.credit(id, { lines: [{ id: line.id, amount: cents(amount) }], reason, time: null, notify: false }),
      ),
    );
  });

const debit = (id: InvoiceId, amount: number, due = "2025-02-01") =>
  operation(
    Billing.withOwnerOf(id)(
      Billing.debit(id, {
        lines: [{ description: "Travel", amount: Amount.Positive.make(amount), taxable: true }],
        reason: "Forgotten",
        due: CalendarDate.make(due),
        notify: false,
      }),
    ),
  );

const refund = (id: InvoiceId, amount: number, way: Parameters<typeof Payments.refund>[1]["way"], reason: string) =>
  Effect.gen(function* () {
    const { payments } = yield* inquiry(Billing.staffView(id));
    const payment = yield* known(Effect.succeed(payments[0]));
    return yield* Payments.refund(payment.id, { amount: Amount.Positive.make(amount), way, reason, notify: false });
  });

const transfer = (reference: string) => ({ _tag: "External", reference }) as const;

const listOf = (id: CustomerId, filter: OwnCorrectionFilter = {}) =>
  inquiry(ofAccount(id)(OwnCorrections.list(filter))).pipe(
    Effect.map(Struct.get("entries")),
    Effect.tap(Schema.decodeEffect(Schema.toType(Schema.Array(OwnCorrectionEntry)), exact)),
  );

const numbersOf = (...asked: Parameters<typeof listOf>) =>
  Effect.map(listOf(...asked), Array.map(Struct.get("number")));

/** What it is, what it comes to, and where that went. */
const told = (...asked: Parameters<typeof listOf>) =>
  Effect.map(
    listOf(...asked),
    Array.map(({ amount, destination, kind, reason }) => [kind, amount, destination?._tag ?? null, reason]),
  );

const summaryOf = (id: CustomerId) =>
  inquiry(ofAccount(id)(OwnCorrections.summary)).pipe(
    Effect.tap(Schema.decodeEffect(Schema.toType(OwnCorrectionSummary), exact)),
  );

const viewOf = (who: CustomerId, id: CorrectionId) =>
  inquiry(ofAccount(who)(OwnCorrections.view(id))).pipe(
    Effect.tap(Schema.decodeEffect(Schema.toType(OwnCorrectionView), exact)),
  );

layer(World.layer, { buildPerTest: true })("What changed after the invoices of a customer", (test) => {
  test.effect("says of each note and refund where its money went", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* raise(id, [1000]);
      yield* credit(invoice.id, 100, "Too many");
      yield* World.pay(invoice, "one");
      yield* debit(invoice.id, 50);
      yield* World.pay(yield* World.invoiceNow(invoice.id), "two");
      yield* credit(invoice.id, 200, "Not delivered");
      yield* refund(invoice.id, 30, { _tag: "Credit" }, "Kept waiting");
      assert.deepStrictEqual(yield* told(id), [
        ["credit_note", World.dollars(-30), "Credit", "Kept waiting"],
        ["credit_note", World.dollars(-200), "Credit", "Not delivered"],
        ["debit_note", World.dollars(50), null, "Forgotten"],
        ["credit_note", World.dollars(-100), "Invoice", "Too many"],
      ]);
    }),
  );

  test.effect("tells money that went back once, with its note or by itself", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* raise(id, [1000]);
      yield* World.pay(invoice, "too-much", 1200);
      // What was paid too much goes back first, and the note tells the rest.
      yield* refund(invoice.id, 500, transfer("back-1"), "Mistake");
      assert.deepStrictEqual(yield* told(id), [
        ["credit_note", World.dollars(-300), "Refund", "Mistake"],
        ["refund", World.dollars(-200), "Refund", "Mistake"],
      ]);
      yield* refund(invoice.id, 100, transfer("back-2"), "Another");
      assert.deepStrictEqual(yield* told(id, { kind: "refund" }), [
        ["refund", World.dollars(-200), "Refund", "Mistake"],
      ]);
      World.isWith(yield* summaryOf(id), {
        credited: World.dollars(400),
        added: World.dollars(0),
        refunded: World.dollars(600),
      });
    }),
  );

  test.effect("is found by kind, number, invoice and year, and by nobody else", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const first = yield* raise(id, [1000]);
      yield* credit(first.id, 100);
      yield* World.setDay("2026-02-01");
      const second = yield* raise(id, [1000]);
      yield* debit(second.id, 50, "2026-03-01");
      yield* World.pay(yield* World.invoiceNow(second.id), "extra", 1150);
      yield* refund(second.id, 100, transfer("back-3"), "");

      assert.deepStrictEqual(yield* numbersOf(id), ["back-3", "DN-1", "CN-1"]);
      assert.deepStrictEqual(yield* numbersOf(id, { kind: "debit_note" }), ["DN-1"]);
      assert.deepStrictEqual(yield* numbersOf(id, { search: "back" }), ["back-3"]);
      assert.deepStrictEqual(yield* numbersOf(id, { search: first.number ?? "" }), ["CN-1"]);
      assert.deepStrictEqual(yield* numbersOf(id, { year: "2025" }), ["CN-1"]);
      const [latest] = yield* listOf(id);
      assert.deepStrictEqual(yield* numbersOf(id, latest === undefined ? {} : { before: latest.id }), ["DN-1", "CN-1"]);
      World.isWith(yield* summaryOf(id), {
        credited: World.dollars(0),
        added: World.dollars(50),
        refunded: World.dollars(100),
        years: ["2026", "2025"],
      });

      assert.deepStrictEqual(yield* numbersOf(grace.id), []);
      assert.deepStrictEqual((yield* summaryOf(grace.id)).years, []);
    }),
  );

  test.effect("is a file with the same rows", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* raise(id, [1000]);
      yield* credit(invoice.id, 100, "Too many");
      const { content } = yield* inquiry(ofAccount(id)(OwnCorrections.file(World.contactOf(id, ["billing"]), {})));
      const text = yield* Stream.mkString(Stream.decodeText(content));
      const [head, row] = String.split("\r\n")(text);
      assert.include(head, "Destination");
      assert.include(row, "CN-1");
      assert.include(row, "Too many");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The page of a note", (test) => {
  test.effect("shows its lines, and the invoice before and after it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.make(19_000) }),
        ),
      );
      const { id } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const invoice = yield* raise(id, [1000, 500]);
      const first = yield* credit(invoice.id, 200);
      yield* debit(invoice.id, 100);
      const last = yield* credit(invoice.id, 300);

      World.isWith(yield* viewOf(id, first), {
        lines: [{ description: "Work for 1000", amount: cents(200) }],
        subtotal: { was: cents(1500), now: cents(1300) },
        taxes: [{ name: "VAT", rate: Rate.make(19_000), was: cents(285), now: cents(247) }],
        total: { was: cents(1785), now: cents(1547) },
        amount: World.dollars(-238),
        destination: { _tag: "Invoice" },
      });
      // What came before a note is in what the invoice was then.
      World.isWith(yield* viewOf(id, last), {
        subtotal: { was: cents(1400), now: cents(1100) },
        total: { was: cents(1666), now: cents(1309) },
      });
      assert.strictEqual(yield* answerOf(viewOf(grace.id, first)), "NotFound");
    }),
  );
});
