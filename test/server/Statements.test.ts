import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Option, Schema, Stream, String, Struct } from "effect";

import { Activity } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId } from "#domain/Ids";
import type { MoneyIn, Refund } from "#domain/Payments";
import type { Statement, StatementRhythm } from "#domain/Statements";
import * as Books from "#server/Books";
import { Database } from "#server/database/Database";
import { enclosures } from "#server/documents/Documents";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { Enclosures } from "#server/mail/Enclosures";
import { inquiry, known, ofAccount } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as StatementSending from "#server/StatementSending";
import * as Transactions from "#server/Transactions";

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
const positive = (value: number) => Amount.Positive.make(value);

/**
 * The database notes when credit was given by its own clock, which is ahead of
 * that of a test. Those moments are in a span that ends far ahead.
 */
const ahead = "2099-12-31";

const statementOf = (id: CustomerId, from: string, until: string) =>
  inquiry(ofAccount(id)(Books.statement({ from: day(from), until: day(until) })));

const chooseSending = (who: CustomerId, every: StatementRhythm | null) =>
  World.onAccount(who, StatementSending.choose({ every }));

/** The day on which the next statement goes to a customer by itself. */
const nextOf = (who: CustomerId) => Effect.map(inquiry(ofAccount(who)(StatementSending.view)), Struct.get("nextOn"));

/** Each line as what it says, what it adds, and what is owed after it. */
const linesOf = ({ lines }: Statement) =>
  Array.map(lines, ({ amount, balance, change }) => [change._tag, amount.amount, balance.amount]);

/** Pays money back that came for an invoice, in the way that is given. */
const refunded = (id: CustomerId, reference: string, value: number, way: Refund["way"]) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const payment = yield* known(read.query.transactions.findFirst({ where: { customerId: id, reference } }));
    yield* Payments.refund(payment.id, {
      amount: positive(value),
      way,
      reason: "Goodwill",
      notify: false,
    });
  });

/** Money that staff note, for some invoices or none. */
const noted = (id: CustomerId, values: Pick<MoneyIn, "amount" | "asCredit" | "invoices" | "reference">) =>
  World.onAccount(
    id,
    Transactions.receive({
      ...values,
      paidOn: World.begin,
      gateway: "Bank",
      fee: Amount.zero,
      note: "",
      notify: false,
    }),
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
  test.effect("is a file with a row for each change", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* invoiced(id, 1000);
      yield* World.pay(invoice, "one", 400);
      const { content } = yield* inquiry(
        ofAccount(id)(Books.file(World.contactOf(id, ["billing"]), { from: day("2025-01-01"), until: day(ahead) })),
      );
      const text = yield* Stream.mkString(Stream.decodeText(content));
      const amounts = Array.map(String.split("\r\n")(text), (row) => Array.drop(String.split(/[,;]/u)(row), 2));
      assert.deepStrictEqual(Array.take(amounts, 3), [
        ["Amount", "Balance due"],
        ["10.00", "10.00"],
        ["-4.00", "6.00"],
      ]);
    }),
  );

  test.effect("begins with what was owed, gives what is owed after each change, and agrees with the ledger", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const first = yield* invoiced(id, 10_000);
      yield* World.setDay("2025-02-10");
      yield* invoiced(id, 5000);
      yield* World.pay(first, "pi_1");
      yield* World.setDay("2025-02-20");
      yield* World.onAccount(id, Ledger.grant(Amount.Amount.make(1000), { _tag: "Adjusted", note: "Sorry" }));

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

  test.effect("takes back with credit notes what went back, and nothing for what came from credit", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const overpaid = yield* invoiced(id, 10_000);
      yield* World.pay(overpaid, "pi_1", 12_000);
      assert.strictEqual(yield* World.creditOf(id), 2000);
      yield* refunded(id, "pi_1", 12_000, { _tag: "External", reference: "re_1" });

      const paid = yield* invoiced(id, 3000);
      yield* World.pay(paid, "pi_2");
      yield* refunded(id, "pi_2", 1000, { _tag: "Credit" });

      const statement = yield* statementOf(id, "2025-01-01", ahead);
      assert.deepStrictEqual(linesOf(statement), [
        ["Invoiced", 10_000, 10_000],
        ["Paid", -12_000, -2000],
        ["PaidBack", 12_000, 10_000],
        ["Credited", -10_000, 0],
        ["Invoiced", 3000, 3000],
        ["Paid", -3000, 0],
        ["Credited", -1000, -1000],
      ]);
      assert.strictEqual(statement.closing.amount, yield* owedNow(id));
    }),
  );

  test.effect("owes nothing for a withdrawn invoice, nor for one that sells credit", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const withdrawn = yield* invoiced(id, 4000);
      yield* World.onAccount(
        id,
        Effect.flatMap(Ledger.invoiceOf(withdrawn.id), (invoice) => Invoices.withdraw(invoice, "withdrawn", "Mistake")),
      );
      const funds = yield* World.onAccount(id, Invoices.sellCredit(Amount.Amount.make(2500), false));
      yield* World.pay(funds, "pi_1");

      const statement = yield* statementOf(id, "2025-01-01", ahead);
      assert.deepStrictEqual(linesOf(statement), [
        ["Invoiced", 4000, 4000],
        ["Credited", -4000, 0],
        ["Paid", -2500, -2500],
      ]);
      assert.strictEqual(statement.closing.amount, yield* owedNow(id));
    }),
  );

  test.effect("counts money for several invoices once, and none that staff only noted", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const first = yield* invoiced(id, 1000);
      const second = yield* invoiced(id, 2000);
      yield* noted(id, {
        amount: positive(3500),
        asCredit: true,
        invoices: World.sharing([second.id, first.id]),
        reference: "t1",
      });
      yield* noted(id, { amount: positive(700), asCredit: false, invoices: [], reference: "t2" });
      yield* World.onAccount(
        id,
        Transactions.payOut({
          amount: positive(500),
          fromCredit: true,
          notify: false,
          paidOn: World.begin,
          gateway: "Bank",
          reference: "t3",
          fee: Amount.zero,
          note: "",
        }),
      );

      const statement = yield* statementOf(id, "2025-01-01", ahead);
      assert.deepStrictEqual(linesOf(statement), [
        ["Invoiced", 1000, 1000],
        ["Invoiced", 2000, 3000],
        ["Paid", -3500, -500],
        ["PaidBack", 500, 0],
      ]);
      assert.deepStrictEqual(statement.lines[2]?.change, {
        _tag: "Paid",
        invoices: [
          { invoiceId: first.id, invoice: first.number ?? "" },
          { invoiceId: second.id, invoice: second.number ?? "" },
        ],
      });
      assert.strictEqual(statement.closing.amount, yield* owedNow(id));
    }),
  );

  test.effect(
    "takes a payment back on the day that a payment provider took it back, so the invoice is owed again",
    () =>
      Effect.gen(function* () {
        const { id } = yield* World.addCustomer();
        const invoice = yield* invoiced(id, 10_000);
        yield* World.onAccount(
          id,
          Effect.flatMap(Ledger.invoiceOf(invoice.id), (now) =>
            Ledger.receive(now, { gateway: "stripe", reference: "pi_1", amount: Amount.Amount.make(10_000) }),
          ),
        );
        yield* World.setDay("2025-02-10");
        // The customer's bank decided for them, and Stripe kept a fee, which is the operator's.
        yield* World.tell({
          _tag: "Disputed",
          payment: "pi_1",
          reference: "du_1",
          amount: World.dollars(10_000),
          reason: "fraudulent",
          state: "lost",
          dueBy: null,
          fee: World.dollars(1500),
          takesBack: true,
        });

        const statement = yield* statementOf(id, "2025-01-01", ahead);
        assert.deepStrictEqual(linesOf(statement), [
          ["Invoiced", 10_000, 10_000],
          ["Paid", -10_000, 0],
          ["Struck", 10_000, 10_000],
        ]);
        assert.strictEqual(statement.lines[2]?.day, "2025-02-10");
        assert.strictEqual(statement.closing.amount, yield* owedNow(id));
      }),
  );

  test.effect("has proformas only once they are paid, as they are in no books before", () =>
    Effect.gen(function* () {
      yield* World.setRules({ proformaNumbers: { format: "PF-{NUMBER}", restarts: "never" } });
      const { id } = yield* World.addCustomer();
      const proforma = yield* invoiced(id, 1000);
      assert.deepStrictEqual((yield* statementOf(id, "2025-01-01", ahead)).lines, []);

      yield* World.pay(proforma, "pi_1");
      const statement = yield* statementOf(id, "2025-01-01", ahead);
      assert.deepStrictEqual(linesOf(statement), [
        ["Invoiced", 1000, 1000],
        ["Paid", -1000, 0],
      ]);
      const { number } = yield* World.invoiceNow(proforma.id);
      assert.notStrictEqual(number, "PF-1");
      assert.deepStrictEqual(statement.lines[0]?.change, {
        _tag: "Invoiced",
        invoiceId: proforma.id,
        invoice: number ?? "",
      });
    }),
  );

  test.effect("has nothing of other customers", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const other = yield* World.addCustomer("Grace Hopper");
      yield* invoiced(other.id, 4000);
      yield* World.onAccount(other.id, Ledger.grant(Amount.Amount.make(100), { _tag: "Adjusted", note: "" }));
      const statement = yield* statementOf(id, "2025-01-01", "2025-01-31");
      assert.deepStrictEqual([statement.opening.amount, statement.lines, statement.closing.amount], [0, [], 0]);
    }),
  );

  test.effect("goes by itself to whoever wants it, once for each month or quarter that is over", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const quiet = yield* World.addCustomer("Grace Hopper");
      const spans = Effect.gen(function* () {
        const { read } = yield* Database;
        const found = yield* read.query.activities.findMany({ orderBy: { id: "asc" } });
        return Array.flatMap(found, ({ activity, customerId }) =>
          Schema.is(Activity)(activity) && activity._tag === "StatementSent"
            ? [{ customerId, span: activity.span }]
            : [],
        );
      });
      yield* invoiced(id, 4000);
      yield* chooseSending(id, "monthly");
      yield* chooseSending(quiet.id, "quarterly");
      assert.deepStrictEqual([yield* nextOf(id), yield* nextOf(quiet.id)], ["2025-02-01", "2025-04-01"]);
      yield* World.dailyWork;
      assert.deepStrictEqual(yield* spans, [], "what was over before is not sent afterwards");

      yield* World.setDay("2025-02-03");
      yield* World.dailyWork;
      yield* World.dailyWork;
      yield* World.setDay("2025-04-01");
      yield* World.dailyWork;
      assert.deepStrictEqual(yield* spans, [
        { customerId: id, span: { from: day("2025-01-01"), until: day("2025-01-31") } },
        { customerId: id, span: { from: day("2025-03-01"), until: day("2025-03-31") } },
      ]);

      yield* chooseSending(id, null);
      yield* World.setDay("2025-05-01");
      yield* World.dailyWork;
      assert.lengthOf(yield* spans, 2);
      assert.isNull(yield* nextOf(id));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("Statement"), 2);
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
      const {
        sheets: [sheet],
      } = yield* Effect.orDie(Schema.decodeEffect(World.Printed)(new TextDecoder().decode(content)));
      World.isWith(sheet, { title: "Kontoauszug", language: "de" });
      assert.deepStrictEqual(
        Array.map(sheet.items?.rows ?? [], (row) => Array.map(row, String.replace(/\u00A0/g, " "))),
        [
          ["01.01.2025", "Anfangssaldo", "", "", "0,00 $"],
          ["15.01.2025", "Rechnung INV-1", "100,00 $", "", "100,00 $"],
        ],
      );
      assert.deepStrictEqual(
        Array.map(sheet.sums, ({ isTotal, value }) => [String.replace(/\u00A0/g, " ")(value), isTotal]),
        [
          ["0,00 $", false],
          ["100,00 $", false],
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
