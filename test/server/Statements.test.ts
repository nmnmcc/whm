import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Option, Schema, String } from "effect";

import { Activity } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId } from "#domain/Ids";
import type { Statement } from "#domain/Statements";
import * as Billing from "#server/Billing";
import * as Books from "#server/Books";
import { Database } from "#server/database/Database";
import { enclosures } from "#server/documents/Documents";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { Enclosures } from "#server/mail/Enclosures";
import { inquiry, ofAccount } from "#server/Operation";

import * as World from "../support/world.ts";

const line = (amount: number) => ({
  kind: "manual" as const,
  description: "Work",
  amount: Amount.Amount.make(amount),
  taxable: false,
});

const invoiced = (id: CustomerId, amount: number) =>
  World.onAccount(id, Invoices.raise({ lines: [line(amount)], due: World.begin }));

const day = (text: string) => CalendarDate.make(text);

/**
 * The database notes when money moved by its own clock, which is ahead of that
 * of a test. Those moments are in a span that ends far ahead.
 */
const ahead = "2099-12-31";

const statementOf = (id: CustomerId, from: string, until: string) =>
  inquiry(ofAccount(id)(Books.statement({ from: day(from), until: day(until) })));

/** Each line as what it says, what it adds, and what is owed after it. */
const linesOf = ({ lines }: Statement) =>
  Array.map(lines, ({ amount, balance, change }) => [change._tag, amount.amount, balance.amount]);

/** An invoice of the account as it is now, with its first payment. */
const withPayment = (invoice: Ledger.Invoice) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const payment = yield* read.query.transactions.findFirst({ where: { invoiceId: invoice.id } });
    return { now: yield* Ledger.invoiceOf(invoice.id), payment: Option.getOrThrow(Option.fromNullishOr(payment)) };
  });

/** Pays some of an invoice back through its gateway. */
const paidBack = (id: CustomerId, invoice: Ledger.Invoice, amount: number, refund: string) =>
  World.onAccount(
    id,
    Effect.flatMap(withPayment(invoice), ({ now, payment }) =>
      Ledger.payBack(now, payment, Amount.Amount.make(amount), refund),
    ),
  );

/** What the ledger says a customer owes now: what is left of unpaid invoices, less their credit. */
const owedNow = (id: CustomerId) =>
  Effect.gen(function* () {
    const unpaid = yield* World.unpaid(id);
    const left = Amount.sumAll(Array.map(unpaid, Ledger.balanceOf));
    return left - (yield* World.creditOf(id));
  });

const world = Layer.provideMerge(enclosures, World.layer);

layer(world, { buildPerTest: true })("The statement of an account", (test) => {
  test.effect("begins with what was owed, gives what is owed after each change, and agrees with the ledger", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const first = yield* invoiced(id, 10_000);
      yield* World.setDay("2025-02-10");
      yield* invoiced(id, 5000);
      yield* World.pay(first, "pi_1");
      yield* World.setDay("2025-02-20");
      yield* World.onAccount(id, Billing.adjustCredit({ amount: Amount.Amount.make(1000), note: "Sorry" }));

      const february = yield* statementOf(id, "2025-02-01", ahead);
      assert.strictEqual(february.opening.amount, 10_000);
      assert.deepStrictEqual(linesOf(february), [
        ["Invoiced", 5000, 15_000],
        ["Paid", -10_000, 5000],
        ["Granted", -1000, 4000],
      ]);
      assert.strictEqual(february.closing.amount, 4000);
      assert.strictEqual(february.closing.amount, yield* owedNow(id));
      assert.deepStrictEqual(february.lines[2]?.change, {
        _tag: "Granted",
        reason: { _tag: "Adjusted", note: "Sorry" },
      });

      const january = yield* statementOf(id, "2025-01-01", "2025-01-31");
      assert.deepStrictEqual(
        [january.opening.amount, linesOf(january), january.closing.amount],
        [0, [["Invoiced", 10_000, 10_000]], 10_000],
      );
    }),
  );

  test.effect("lowers what was charged for money that went back, but not for what came from credit", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const overpaid = yield* invoiced(id, 10_000);
      yield* World.pay(overpaid, "pi_1", 12_000);
      assert.strictEqual(yield* World.creditOf(id), 2000);
      assert.isTrue(yield* paidBack(id, overpaid, 12_000, "re_1"));

      const paid = yield* invoiced(id, 3000);
      yield* World.pay(paid, "pi_2");
      yield* World.onAccount(
        id,
        Effect.flatMap(withPayment(paid), ({ now, payment }) =>
          Ledger.refundToCredit(now, payment, Amount.Amount.make(1000)),
        ),
      );

      const statement = yield* statementOf(id, "2025-01-01", ahead);
      assert.deepStrictEqual(linesOf(statement), [
        ["Invoiced", 10_000, 10_000],
        ["Invoiced", 3000, 13_000],
        ["Paid", -12_000, 1000],
        ["Reduced", -10_000, -9000],
        ["PaidBack", 12_000, 3000],
        ["Paid", -3000, 0],
        ["Reduced", -1000, -1000],
      ]);
      assert.strictEqual(statement.closing.amount, yield* owedNow(id));
    }),
  );

  test.effect("owes nothing for a cancelled invoice, nor for one that sells credit", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const cancelled = yield* invoiced(id, 4000);
      yield* World.onAccount(
        id,
        Effect.flatMap(Ledger.invoiceOf(cancelled.id), (invoice) => Invoices.cancel(invoice)),
      );
      const funds = yield* World.onAccount(id, Invoices.sellCredit(Amount.Amount.make(2500)));
      yield* World.pay(funds, "pi_1");

      const statement = yield* statementOf(id, "2025-01-01", ahead);
      assert.deepStrictEqual(linesOf(statement), [
        ["Invoiced", 4000, 4000],
        ["Cancelled", -4000, 0],
        ["Paid", -2500, -2500],
      ]);
      assert.strictEqual(statement.closing.amount, yield* owedNow(id));
    }),
  );

  test.effect("has nothing of other customers", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const other = yield* World.addCustomer("Grace Hopper");
      yield* invoiced(other.id, 4000);
      yield* World.onAccount(other.id, Billing.adjustCredit({ amount: Amount.Amount.make(100), note: "" }));
      const statement = yield* statementOf(id, "2025-01-01", "2025-01-31");
      assert.deepStrictEqual([statement.opening.amount, statement.lines, statement.closing.amount], [0, [], 0]);
    }),
  );

  test.effect("is mailed to the customer with its document, in their language, and the log says so", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada", { language: "de" });
      yield* invoiced(id, 10_000);
      const span = { from: day("2025-01-01"), until: day("2025-01-31") };
      yield* World.onAccount(id, Books.send(span));
      yield* World.work;

      assert.strictEqual(yield* World.mailsOf("Statement"), 1);
      const enclosed = yield* Effect.flatMap(Enclosures, (of) => of({ _tag: "Statement", customerId: id, span }));
      const { content } = Option.getOrThrow(Array.head(enclosed));
      const sheet = yield* Effect.orDie(Schema.decodeEffect(World.PrintedSheet)(new TextDecoder().decode(content)));
      World.isWith(sheet, { title: "Kontoauszug", language: "de" });
      assert.deepStrictEqual(
        Array.map(sheet.items.rows, (row) => Array.map(row, String.replace(/\u00A0/g, " "))),
        [["15.01.2025", "Rechnung INV-1", "100,00 $", "", "100,00 $"]],
      );
      assert.deepStrictEqual(
        Array.map(sheet.sums, ({ isTotal, value }) => [String.replace(/\u00A0/g, " ")(value), isTotal]),
        [
          ["0,00 $", false],
          ["100,00 $", true],
        ],
      );

      const { read } = yield* Database;
      const logged = yield* read.query.activities.findMany({ where: { customerId: id } });
      assert.isTrue(
        Array.some(logged, ({ activity }) => Schema.is(Activity)(activity) && activity._tag === "StatementSent"),
      );
    }),
  );
});
