import { assert, layer } from "@effect/vitest";
import { eq, sql } from "drizzle-orm";
import { Array, Effect, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CreditNoteInput } from "#domain/Corrections";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { CurrencyCode } from "#domain/Text";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { correctionPdf, invoicePdf, ownCorrectionPdf } from "#server/documents/Documents";
import * as InvoiceList from "#server/InvoiceList";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import * as Numbers from "#server/Numbers";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnCorrections from "#server/OwnCorrections";
import * as Payments from "#server/Payments";
import * as Sequences from "#server/Sequences";

import { answerOf, telling } from "../support/desk.ts";
import * as World from "../support/world.ts";

const amountOf = (cents: number) => Amount.Amount.make(cents);
const line = (amount: number, taxable = true): Invoices.Line => ({
  kind: "manual",
  description: `Work for ${amount}`,
  amount: amountOf(amount),
  taxable,
});

const vat = (rate: number, rules: Parameters<typeof World.setRules>[0] = {}) =>
  Effect.andThen(
    World.setRules({ taxes: true, ...rules }),
    operation(
      Writer.use((writer) =>
        writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.make(rate) }),
      ),
    ),
  );

const raise = (customerId: CustomerId, amounts: ReadonlyArray<number>) =>
  World.onAccount(
    customerId,
    Invoices.raise({ lines: Array.map(amounts, (amount) => line(amount)), due: World.begin, owed: true }),
  );

const view = (id: InvoiceId) => inquiry(Billing.staffView(id));

/** Takes back the first lines of an invoice, or the given parts of them. */
const credit = (id: InvoiceId, amounts: ReadonlyArray<number>, values: Partial<CreditNoteInput> = {}) =>
  Effect.gen(function* () {
    const { lines } = yield* view(id);
    return yield* operation(
      Billing.withOwnerOf(id)(
        Billing.credit(id, {
          lines: Array.zipWith(lines, amounts, (item, amount) => ({ id: item.id, amount: amountOf(amount) })),
          reason: "Not delivered",
          time: null,
          notify: false,
          ...values,
        }),
      ),
    );
  });

const debit = (id: InvoiceId, amount: number, due = "2025-02-01", notify = false) =>
  operation(
    Billing.withOwnerOf(id)(
      Billing.debit(id, {
        lines: [{ description: "Travel", amount: Amount.Positive.make(amount), taxable: true }],
        reason: "Forgotten",
        due: CalendarDate.make(due),
        notify,
      }),
    ),
  );

const cancel = (id: InvoiceId, reason = "") =>
  operation(Billing.withOwnerOf(id)(Billing.cancel(id, { time: null, reason })));

/** The kinds, numbers, reasons and totals of what corrects an invoice. */
const notesOf = (id: InvoiceId) =>
  Effect.map(view(id), ({ corrections }) =>
    Array.map(corrections, ({ kind, number, reason, total }) => [kind, number, reason, total] as const),
  );

const payBack = (id: InvoiceId, amount: number, values: Partial<Parameters<typeof Payments.refund>[1]> = {}) =>
  Effect.gen(function* () {
    const { payments } = yield* view(id);
    const payment = yield* known(Effect.succeed(payments[0]));
    return yield* Payments.refund(payment.id, {
      amount: Amount.Positive.make(amount),
      way: { _tag: "External", reference: `transfer-${amount}` },
      reason: "",
      notify: false,
      ...values,
    });
  });

const strike = (id: InvoiceId) =>
  Effect.gen(function* () {
    const { payments } = yield* view(id);
    const payment = yield* known(Effect.succeed(payments[0]));
    return yield* Payments.strike(payment.id);
  });

const sheetOf = <E, R>(pdf: Effect.Effect<{ readonly content: Uint8Array }, E, R>) =>
  Effect.flatMap(inquiry(pdf), ({ content }) =>
    Effect.map(
      Effect.orDie(Schema.decodeEffect(World.Printed)(new TextDecoder().decode(content))),
      ({ sheets }) => sheets[0],
    ),
  );

/** Whether the database lets something be written. */
const change = <A, E, R>(run: (writer: Writer["Service"]) => Effect.Effect<A, E, R>) =>
  Effect.map(Effect.exit(operation(Writer.use(run))), ({ _tag }) => _tag);

const listed = (who: CustomerId) =>
  Effect.map(inquiry(ofAccount(who)(OwnCorrections.list({}))), ({ entries }) =>
    Array.map(entries, ({ amount, invoice, number }) => [number, invoice?.number, amount]),
  );

const numbered = (id: CustomerId) => Effect.map(raise(id, [1000]), ({ number }) => number);
const advance = (next: number) =>
  operation(Sequences.edit("invoice", { format: "INV-{NUMBER}", restarts: "never", next }));

layer(World.layer, { buildPerTest: true })("What an issued invoice says", (test) => {
  test.effect("is refused any change by the database", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id } = yield* raise(customerId, [1000]);
      yield* credit(id, [400]);
      const { invoices, invoiceItems, corrections, creditedItems } = tables;
      const here = eq(invoices.id, id);
      const refused = [
        change((writer) => writer.update(invoices).set({ notes: "Other" }).where(here)),
        change((writer) => writer.update(invoices).set({ number: "INV-99" }).where(here)),
        change((writer) =>
          writer
            .update(invoices)
            .set({ dueAsIssued: CalendarDate.make("2026-01-01") })
            .where(here),
        ),
        change((writer) =>
          writer
            .update(invoices)
            .set({ adjusted: amountOf(0) })
            .where(here),
        ),
        change((writer) => writer.update(invoices).set({ status: "cancelled" }).where(here)),
        change((writer) => writer.insert(invoiceItems).values({ ...line(100), invoiceId: id })),
        change((writer) => writer.update(invoiceItems).set({ description: "Other" })),
        change((writer) => writer.update(invoiceItems).set({ credited: amountOf(0) })),
        change((writer) => writer.update(invoiceItems).set({ standing: "withdrawn" })),
        change((writer) => writer.delete(invoiceItems)),
        change((writer) => writer.update(corrections).set({ reason: "Other" })),
        change((writer) => writer.delete(creditedItems)),
        change((writer) => writer.delete(corrections)),
        // A note whose lines do not come to what it says.
        change((writer) =>
          writer.insert(corrections).values({
            invoiceId: id,
            kind: "credit_note",
            number: "CN-99",
            issuedOn: World.begin,
            reason: "",
            subtotal: amountOf(10),
            tax1: amountOf(0),
            tax2: amountOf(0),
            total: amountOf(10),
          }),
        ),
      ];
      assert.deepStrictEqual(Array.dedupe(yield* Effect.all(refused)), ["Failure"]);
      const later = change((writer) =>
        writer
          .update(invoices)
          .set({ dueOn: CalendarDate.make("2025-03-01") })
          .where(here),
      );
      assert.strictEqual(yield* later, "Success");
      World.isWith(yield* World.invoiceNow(id), { total: 1000, payable: 600, status: "unpaid", notes: "" });
    }),
  );

  test.effect("stands in its document with everything that came after it", () =>
    Effect.gen(function* () {
      yield* vat(19_000);
      const { id: customerId } = yield* World.addCustomer();
      const { id } = yield* raise(customerId, [1000, 500]);
      const before = yield* sheetOf(invoicePdf(id));
      yield* credit(id, [500]);
      yield* operation(Billing.withOwnerOf(id)(Invoices.defer(id, CalendarDate.make("2025-03-01"))));
      const after = yield* sheetOf(invoicePdf(id));
      assert.deepStrictEqual(after.items, before.items);
      assert.deepStrictEqual(after.facts.slice(0, 2), before.facts.slice(0, 2));
      assert.deepStrictEqual(after.facts[2], { label: "Extended to", value: "1 Mar 2025" });
      assert.deepStrictEqual(after.sums.slice(0, before.sums.length), before.sums);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A credit note", (test) => {
  test.effect("ends an invoice that is cancelled, with its taxes and a reason", () =>
    Effect.gen(function* () {
      yield* vat(19_000);
      const { id: customerId } = yield* World.addCustomer();
      const invoice = yield* raise(customerId, [1000, 333]);
      yield* World.pay(invoice, "part", 500);
      assert.deepStrictEqual(yield* telling(cancel(invoice.id, "Written twice")), ["CreditNoteIssued to Customer"]);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled", total: 1586, payable: 0, paid: 500 });
      assert.deepStrictEqual(yield* notesOf(invoice.id), [["credit_note", "CN-1", "Written twice", amountOf(1586)]]);
      // What was paid is not lost.
      assert.strictEqual(yield* World.creditOf(customerId), 500);
      assert.strictEqual(yield* answerOf(cancel(invoice.id)), "invoice_not_unpaid");
      assert.strictEqual(yield* answerOf(credit(invoice.id, [1])), "NotFound");
    }),
  );

  test.effect("takes back some lines, and the last one all that is left, to the last cent", () =>
    Effect.gen(function* () {
      yield* vat(7_700);
      const { id: customerId } = yield* World.addCustomer();
      const { id, total } = yield* raise(customerId, [333, 333, 333]);
      const { lines } = yield* view(id);
      yield* Effect.forEach(lines, ({ id: item }) =>
        operation(
          Billing.withOwnerOf(id)(
            Billing.credit(id, {
              lines: [{ id: item, amount: amountOf(333) }],
              reason: "Not delivered",
              time: null,
              notify: true,
            }),
          ),
        ),
      );
      const notes = yield* notesOf(id);
      assert.deepStrictEqual(
        Array.map(notes, ([, number]) => number),
        ["CN-1", "CN-2", "CN-3"],
      );
      assert.strictEqual(Amount.sumAll(Array.map(notes, ([, , , amount]) => amount)), total);
      World.isWith(yield* World.invoiceNow(id), { status: "cancelled", payable: 0 });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("CreditNoteIssued"), 3);
    }),
  );

  test.effect("leaves the rest of the invoice owed, and gives back what was paid beyond it", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const invoice = yield* raise(customerId, [1000, 500]);
      yield* credit(invoice.id, [250]);
      World.isWith(yield* view(invoice.id), { status: "unpaid", balance: World.dollars(1250) });
      yield* World.pay(invoice, "rest");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", paid: 1250 });
      yield* credit(invoice.id, [750]);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", payable: 500, credit: -750 });
      assert.strictEqual(yield* World.creditOf(customerId), 750);
      const { lines } = yield* view(invoice.id);
      assert.deepStrictEqual(Array.map(lines, Struct.pick(["credited", "standing"])), [
        { credited: amountOf(1000), standing: "withdrawn" },
        { credited: amountOf(0), standing: "billed" },
      ]);
    }),
  );

  test.effect("never takes back more than is left, whoever else does the same at the time", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const other = yield* raise((yield* World.addCustomer("Grace")).id, [1000]);
      const { id } = yield* raise(customerId, [1000, 10]);
      assert.strictEqual(yield* answerOf(credit(id, [1001])), "invoice_items_credited");
      assert.strictEqual(yield* answerOf(credit(id, [-1])), "correction_exceeds_invoice");
      const foreign = Billing.credit(id, {
        lines: Array.map((yield* view(other.id)).lines, (item) => ({ id: item.id, amount: amountOf(10) })),
        reason: "Mistake",
        time: null,
        notify: false,
      });
      assert.strictEqual(yield* answerOf(operation(Billing.withOwnerOf(id)(foreign))), "NotFound");
      const answers = yield* Effect.all(
        Array.makeBy(4, () => answerOf(credit(id, [400]))),
        { concurrency: "unbounded" },
      );
      assert.lengthOf(
        Array.filter(answers, (answer) => answer === "done"),
        2,
      );
      World.isWith(yield* World.invoiceNow(id), { payable: 210 });
      assert.deepStrictEqual(
        Array.map(yield* notesOf(id), ([, number]) => number),
        ["CN-1", "CN-2"],
      );
    }),
  );

  test.effect("over the time of a paid service makes that time due again, unless it is given away", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const { entries } = yield* inquiry(InvoiceList.list({ customerId }));
      const first = yield* known(Effect.succeed(entries[0]));
      assert.strictEqual(yield* answerOf(credit(first.id, [1000])), "invoice_covers_time");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-15" });
      // A part of the price leaves the customer the time.
      yield* credit(first.id, [100]);
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-15" });
      yield* credit(first.id, [900], { time: "rebilled" });
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-01-15", nextInvoice: "2025-01-15" });
      World.isWith(yield* World.invoiceNow(first.id), { status: "refunded", payable: 0 });
      assert.strictEqual(yield* World.creditOf(customerId), 1000);
    }),
  );

  test.effect("is a document that only its customer and staff can read", () =>
    Effect.gen(function* () {
      yield* vat(19_000);
      const { id: customerId } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace");
      const { id } = yield* raise(customerId, [1000]);
      const correctionId = yield* credit(id, [500]);
      const sheet = yield* sheetOf(correctionPdf(correctionId));
      World.isWith(sheet, { title: "Credit note", number: "CN-1" });
      assert.deepInclude(sheet.facts, { label: "Reason", value: "Not delivered" });
      assert.deepInclude(sheet.facts, { label: "For invoice", value: "INV-1" });
      assert.deepStrictEqual(
        Array.map(sheet.sums, ({ value }) => value),
        ["US$5.00", "US$0.95", "US$5.95"],
      );
      const own = (who: CustomerId) => inquiry(ofAccount(who)(ownCorrectionPdf(correctionId)));
      assert.strictEqual(yield* answerOf(own(customerId)), "done");
      assert.strictEqual(yield* answerOf(own(grace.id)), "NotFound");
      assert.deepStrictEqual(yield* listed(customerId), [["CN-1", "INV-1", World.dollars(-595)]]);
      assert.deepStrictEqual(yield* listed(grace.id), []);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A debit note", (test) => {
  test.effect("has an invoice paid again as far as the credit does not cover it", () =>
    Effect.gen(function* () {
      yield* vat(20_000);
      const { id: customerId } = yield* World.addCustomer();
      const invoice = yield* raise(customerId, [1000]);
      yield* World.pay(invoice, "payment");
      yield* World.onAccount(customerId, Ledger.grant(amountOf(100), { _tag: "Adjusted", note: "Gift" }));
      assert.strictEqual(yield* answerOf(debit(invoice.id, 500, "2025-01-14")), "due_too_early");
      assert.deepStrictEqual(yield* telling(debit(invoice.id, 500, "2025-02-01", true)), [
        "DebitNoteIssued to Customer",
      ]);
      World.isWith(yield* World.invoiceNow(invoice.id), {
        status: "unpaid",
        total: 1200,
        payable: 1800,
        paid: 1200,
        credit: 100,
        dueOn: "2025-02-01",
        dueAsIssued: "2025-01-15",
      });
      assert.deepStrictEqual(yield* notesOf(invoice.id), [["debit_note", "DN-1", "Forgotten", amountOf(600)]]);
      yield* World.pay(invoice, "rest");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", paid: 1700 });
      // What it added can be taken back as well.
      const { lines } = yield* view(invoice.id);
      const travel = yield* Effect.fromOption(Array.findFirst(lines, ({ correctionId }) => correctionId !== null));
      yield* operation(
        Billing.withOwnerOf(invoice.id)(
          Billing.credit(invoice.id, {
            lines: [{ id: travel.id, amount: travel.amount }],
            reason: "Mistake",
            time: null,
            notify: false,
          }),
        ),
      );
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", payable: 1200 });
    }),
  );

  test.effect("says that someone was late, once", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        lateFee: { after: 2, fee: { _tag: "Share", rate: 5000 }, minimum: null },
        suspendAfter: null,
      });
      const { id: customerId } = yield* World.addCustomer();
      const invoice = yield* raise(customerId, [10_000]);
      yield* World.liveThrough("2025-01-17");
      yield* World.liveThrough("2025-01-18");
      assert.deepStrictEqual(yield* notesOf(invoice.id), [["debit_note", "DN-1", "Payment overdue", amountOf(500)]]);
      assert.strictEqual(yield* World.mailsOf("DebitNoteIssued"), 1);
      // The fee falls with the debt that it was raised on.
      yield* cancel(invoice.id);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "cancelled", payable: 0 });
    }),
  );

  test.effect("costs no less than the operator wants, in the currency of the customer", () =>
    Effect.gen(function* () {
      const late = { after: 2, fee: { _tag: "Share", rate: 5000 }, minimum: 300 } as const;
      yield* World.setRules({ lateFee: late });
      const { id: customerId } = yield* World.addCustomer();
      const yen = yield* World.addCustomer("Hanako", { currency: CurrencyCode.make("JPY") });
      const small = yield* raise(customerId, [1000]);
      const big = yield* raise(customerId, [10_000]);
      const foreign = yield* raise(yen.id, [1000]);
      yield* World.liveThrough("2025-01-17");
      const fees = yield* Effect.forEach([small, big, foreign], ({ id }) =>
        Effect.map(World.invoiceNow(id), Struct.get("adjusted")),
      );
      assert.deepStrictEqual<unknown>(fees, [300, 500, 450]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Money that goes back", (test) => {
  test.effect("takes a credit note for what was paid for, and none for what was paid in excess", () =>
    Effect.gen(function* () {
      yield* vat(20_000);
      const { id: customerId } = yield* World.addCustomer();
      const invoice = yield* raise(customerId, [1000]);
      yield* World.pay(invoice, "payment", 1500);
      assert.strictEqual(yield* World.creditOf(customerId), 300);
      yield* payBack(invoice.id, 300);
      assert.deepStrictEqual(yield* notesOf(invoice.id), []);
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      const told = yield* telling(payBack(invoice.id, 601, { notify: true, reason: "Goodwill" }));
      assert.deepStrictEqual(told, ["PaymentRefunded to Customer"]);
      assert.deepStrictEqual(yield* notesOf(invoice.id), [["credit_note", "CN-1", "Goodwill", amountOf(601)]]);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "paid", payable: 599, paid: 599 });
      yield* payBack(invoice.id, 599, { way: { _tag: "Credit" } });
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "refunded", payable: 0, credit: -599 });
      assert.strictEqual(yield* World.creditOf(customerId), 599);
      const { read } = yield* Database;
      const notes = yield* read.query.corrections.findMany();
      assert.deepStrictEqual(
        [Amount.sumAll(Array.map(notes, Struct.get("tax1"))), Amount.sumAll(Array.map(notes, Struct.get("total")))],
        [amountOf(200), amountOf(1200)],
      );
    }),
  );

  test.effect("of an invoice that is not paid yet leaves all of it owed", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const invoice = yield* raise(customerId, [1000]);
      yield* World.pay(invoice, "part", 400);
      yield* payBack(invoice.id, 400);
      World.isWith(yield* view(invoice.id), { status: "unpaid", balance: World.dollars(1000), corrections: [] });
    }),
  );

  test.effect("was never there if the payment is taken out of the books", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const service = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const { entries } = yield* inquiry(InvoiceList.list({ customerId }));
      const { id } = yield* known(Effect.succeed(entries[0]));
      yield* strike(id);
      World.isWith(yield* World.invoiceNow(id), { status: "unpaid", paid: 0, payable: 1000, paidOn: null });
      World.isWith(yield* World.serviceNow(service.id), { status: "active", nextDue: "2025-01-15" });
      assert.deepStrictEqual(yield* notesOf(id), []);
      assert.strictEqual(yield* answerOf(strike(id)), "amount_exceeds_balance");
      yield* World.pay({ customerId, id }, "right");
      World.isWith(yield* World.serviceNow(service.id), { nextDue: "2025-02-15" });
    }),
  );

  test.effect("that had become credit is taken back with the payment", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const invoice = yield* raise(customerId, [1000]);
      yield* World.pay(invoice, "payment", 1500);
      yield* strike(invoice.id);
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid", paid: 0, credit: 0 });
      // Credit that was spent cannot come back.
      yield* World.pay(invoice, "again", 1500);
      yield* raise(customerId, [500]);
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      const { read } = yield* Database;
      const again = yield* known(read.query.transactions.findFirst({ where: { reference: "again" } }));
      assert.strictEqual(yield* answerOf(Payments.strike(again.id)), "customers_credit_covers");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A proforma", (test) => {
  const proformas = { proformaNumbers: { format: "PF-{NUMBER}", restarts: "never" } } as const;

  test.effect("becomes an invoice with the next number on the day of its payment", () =>
    Effect.gen(function* () {
      yield* World.setRules(proformas);
      const { id: customerId } = yield* World.addCustomer();
      const one = yield* raise(customerId, [1000]);
      const two = yield* raise(customerId, [2000]);
      assert.deepStrictEqual([one.number, two.number], ["PF-1", "PF-2"]);
      World.isWith(yield* view(two.id), { isProforma: true });
      World.isWith(yield* sheetOf(invoicePdf(two.id)), { title: "Pro forma invoice", number: "PF-2" });
      yield* World.setDay("2025-01-20");
      yield* World.pay(two, "part", 500);
      World.isWith(yield* World.invoiceNow(two.id), { number: "PF-2", status: "unpaid" });
      yield* World.pay(two, "rest");
      const paid = yield* World.invoiceNow(two.id);
      World.isWith(paid, { number: "INV-1", proforma: "PF-2", status: "paid", issuedOn: "2025-01-20" });
      const sheet = yield* sheetOf(invoicePdf(two.id));
      World.isWith(sheet, { title: "Invoice", number: "INV-1" });
      assert.deepInclude(sheet.facts, { label: "Pro forma invoice", value: "PF-2" });
      World.isWith(yield* World.invoiceNow(one.id), { number: "PF-1", status: "unpaid" });
    }),
  );

  test.effect("is in no books: it can be changed, and ends without a credit note", () =>
    Effect.gen(function* () {
      yield* World.setRules(proformas);
      const { id: customerId } = yield* World.addCustomer();
      const { id } = yield* raise(customerId, [1000]);
      assert.strictEqual(yield* answerOf(credit(id, [100])), "invoice_not_final");
      assert.strictEqual(yield* answerOf(debit(id, 100)), "invoice_not_final");
      const work = { description: "Less work", amount: amountOf(700), taxable: false };
      const edited = { due: CalendarDate.make("2025-02-01"), notes: "", lines: [work] };
      yield* operation(Billing.withOwnerOf(id)(Billing.edit(id, edited)));
      World.isWith(yield* World.invoiceNow(id), { total: 700, number: "PF-1", dueOn: "2025-02-01" });
      assert.deepStrictEqual(yield* telling(cancel(id)), []);
      World.isWith(yield* view(id), { status: "cancelled", corrections: [] });
      const next = yield* raise(customerId, [0]);
      World.isWith(next, { number: "INV-1", status: "paid" });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The numbers of documents", (test) => {
  test.effect("have no gaps, whatever happens at the same time and whatever fails", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace");
      const failing = World.onAccount(
        customerId,
        Effect.andThen(Invoices.raise({ lines: [line(500)], due: World.begin }), Ledger.refuse("account_has_credit")),
      );
      yield* Effect.all(
        Array.makeBy(12, (index) =>
          index % 3 === 0 ? Effect.ignore(failing) : raise(index % 2 === 0 ? customerId : grace.id, [100]),
        ),
        { concurrency: "unbounded", discard: true },
      );
      const { read } = yield* Database;
      const all = yield* read.query.invoices.findMany({ columns: { number: true } });
      assert.sameMembers(
        Array.map(all, ({ number }) => number),
        Array.makeBy(8, (index) => `INV-${index + 1}`),
      );
    }),
  );

  test.effect("begin anew with the year, and are counted for each kind of document", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        invoiceNumbers: { format: "{YEAR}-{NUMBER}", restarts: "yearly" },
        creditNoteNumbers: { format: "C{YEAR}{MONTH}-{NUMBER}", restarts: "monthly" },
        debitNoteNumbers: null,
      });
      const { id } = yield* World.addCustomer();
      const first = yield* raise(id, [1000]);
      assert.strictEqual(first.number, "2025-1");
      yield* credit(first.id, [100]);
      yield* credit(first.id, [100]);
      // Debit notes have no numbers of their own here.
      yield* debit(first.id, 100);
      assert.strictEqual(yield* numbered(id), "2025-3");
      yield* World.setDay("2025-02-10");
      yield* credit(first.id, [100]);
      assert.deepStrictEqual(
        Array.map(yield* notesOf(first.id), ([, number]) => number),
        ["C202501-1", "C202501-2", "2025-2", "C202502-1"],
      );
      assert.strictEqual(yield* numbered(id), "2025-4");
      yield* World.setDay("2026-01-01");
      assert.strictEqual(yield* numbered(id), "2026-1");
      // The day goes back if the operator moves to another time zone, but the numbers do not.
      yield* World.setDay("2025-12-31");
      assert.strictEqual(yield* numbered(id), "2026-2");
    }),
  );

  test.effect("go on from a higher one that staff choose, but never from a lower one", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* advance(1);
      yield* advance(500);
      assert.strictEqual(yield* numbered(id), "INV-500");
      assert.strictEqual(yield* answerOf(advance(500)), "number_given");
      yield* advance(501);
      const numbers = yield* inquiry(Numbers.list());
      assert.deepStrictEqual(Array.map(numbers, Struct.get("written")), ["INV-501", "CN-1", "DN-1"]);
    }),
  );

  test.effect("have their format, what they begin anew with and how they go on in one change", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const first = yield* raise(id, [1000]);
      yield* credit(first.id, [100]);
      const counting = Effect.map(inquiry(Sequences.all()), (all) =>
        Array.map(all, ({ document, isOwn, issued, next, series }) => [document, isOwn, series.format, next, issued]),
      );
      assert.sameDeepMembers(yield* counting, [
        ["invoice", true, "INV-{NUMBER}", 2, 1],
        ["credit_note", true, "CN-{NUMBER}", 2, 1],
        ["debit_note", true, "DN-{NUMBER}", 1, 0],
        ["proforma", false, "PF-{NUMBER}", 1, 0],
      ]);

      const yearly = { format: "{YEAR}-{NUMBER}", restarts: "yearly" } as const;
      // Nothing of a change holds if the number has been given.
      assert.strictEqual(yield* answerOf(operation(Sequences.edit("invoice", { ...yearly, next: 1 }))), "number_given");
      yield* operation(Sequences.edit("invoice", { ...yearly, next: 40 }));
      yield* operation(Sequences.edit("proforma", { format: "P{NUMBER}", restarts: "never", next: 5 }));
      yield* operation(Sequences.stop("credit_note"));
      assert.strictEqual(
        yield* answerOf(operation(Sequences.edit("debit_note", { ...yearly, next: 1 }))),
        "numbers_alike",
      );
      assert.sameDeepMembers(yield* counting, [
        ["invoice", true, "{YEAR}-{NUMBER}", 40, 1],
        ["credit_note", false, "CN-{NUMBER}", 2, 1],
        ["debit_note", true, "DN-{NUMBER}", 1, 0],
        ["proforma", true, "P{NUMBER}", 5, 0],
      ]);
    }),
  );

  test.effect("are never given twice, also if the format goes back to one that was in use", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      assert.strictEqual(yield* numbered(id), "INV-1");
      yield* operation(Writer.use((writer) => writer.update(tables.counters).set({ last: sql`0` })));
      assert.strictEqual(yield* answerOf(raise(id, [1000])), "invoices_number_taken");
    }),
  );
});
