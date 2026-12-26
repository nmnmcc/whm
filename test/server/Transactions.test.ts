import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId, TransactionId } from "#domain/Ids";
import {
  type MoneyIn,
  type MoneyOut,
  type Refund,
  type TransactionCorrection,
  type TransactionEdit,
  type TransactionFilter,
  type TransactionView,
} from "#domain/Payments";
import { CurrencyCode } from "#domain/Text";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnCredit from "#server/OwnCredit";
import * as Payments from "#server/Payments";
import * as Reports from "#server/Reports";
import * as Transactions from "#server/Transactions";

import { addAdmin, answerOf, asAdmin } from "../support/desk.ts";
import * as Mail from "../support/mail.ts";
import * as World from "../support/world.ts";

const on = (day: string) => CalendarDate.make(day);

const invoiceFor = (customerId: CustomerId, amount: number) =>
  Effect.map(
    World.onAccount(
      customerId,
      Invoices.raise({
        lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(amount), taxable: false }],
        due: World.begin,
      }),
    ),
    Struct.get("id"),
  );

const transfer = { paidOn: World.begin, gateway: "banktransfer", fee: Amount.zero, note: "" } as const;

/** Has the same administrator do everything. */
const asStaff = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const found = yield* read.query.admins.findFirst({ columns: { id: true } });
    return yield* asAdmin(found?.id ?? (yield* addAdmin("Grace")))(effect);
  });

const receive = (
  customerId: CustomerId,
  reference: string,
  amount: number,
  invoices: ReadonlyArray<InvoiceId>,
  values: Partial<MoneyIn> = {},
) =>
  World.onAccount(
    customerId,
    Transactions.receive({
      ...transfer,
      reference,
      amount: Amount.Positive.make(amount),
      invoices: World.sharing(invoices),
      asCredit: true,
      notify: false,
      ...values,
    }),
  ).pipe(asStaff);

const named = (id: InvoiceId, amount: number) => ({ id, amount: Amount.Positive.make(amount) });

const payOut = (customerId: CustomerId, reference: string, amount: number, values: Partial<MoneyOut> = {}) =>
  World.onAccount(
    customerId,
    Transactions.payOut({
      ...transfer,
      reference,
      amount: Amount.Positive.make(amount),
      fromCredit: true,
      notify: false,
      ...values,
    }),
  ).pipe(asStaff);

const refund = (id: TransactionId, amount: number, values: Partial<Refund> = {}) =>
  Payments.refund(id, {
    amount: Amount.Positive.make(amount),
    way: { _tag: "External", reference: `back ${amount}` },
    reason: "",
    notify: false,
    ...values,
  });

const viewOf = (id: TransactionId) => inquiry(Transactions.view(id));
const sharesOf = ({ invoices }: TransactionView) => Array.map(invoices, ({ amount }): number => amount);

const edit = (id: TransactionId, input: TransactionEdit) =>
  operation(Transactions.withOwnerOf(id)(Transactions.edit(id, input)));

const statusOf = (id: InvoiceId) => Effect.map(World.invoiceNow(id), Struct.get("status"));

layer(World.layer, { buildPerTest: true })("A payment", (test) => {
  test.effect("pays several invoices in the order that was chosen, and the rest becomes credit", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const ids = yield* Effect.forEach([1000, 2000, 3000], (amount) => invoiceFor(customerId, amount));
      const [one, two, three] = ids;
      assert(one !== undefined && two !== undefined && three !== undefined);
      const first = yield* receive(customerId, "T-1", 3500, [three, one, two]);
      assert.deepStrictEqual(yield* Effect.forEach(ids, statusOf), ["unpaid", "unpaid", "paid"]);
      World.isWith(yield* World.invoiceNow(one), { paid: 500, credit: 0 });
      assert.deepStrictEqual(sharesOf(yield* viewOf(first)), [500, 3000]);

      const second = yield* receive(customerId, "T-2", 2750, [one, two]);
      assert.deepStrictEqual(yield* Effect.forEach(ids, statusOf), ["paid", "paid", "paid"]);
      assert.strictEqual(yield* World.creditOf(customerId), 250);
      World.isWith(yield* viewOf(second), { credit: 250, refundable: 250, kind: "payment" });
      const own = yield* inquiry(ofAccount(customerId)(Billing.view(one)));
      assert.deepStrictEqual(
        Array.map(own.payments, ({ amount, reference }) => [reference, amount]),
        [
          ["T-1", 500],
          ["T-2", 500],
        ],
      );
    }),
  );

  test.effect("gives an invoice what is named for it, and the others what is left", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const ids = yield* Effect.forEach([1000, 2000, 3000], (amount) => invoiceFor(customerId, amount));
      const [one, two, three] = ids;
      assert(one !== undefined && two !== undefined && three !== undefined);
      const over = { invoices: [named(one, 1001)] };
      assert.strictEqual(yield* answerOf(receive(customerId, "T-1", 5000, [], over)), "amount_exceeds_balance");
      const many = { invoices: [named(two, 1500), named(three, 1501)] };
      assert.strictEqual(yield* answerOf(receive(customerId, "T-1", 3000, [], many)), "shares_exceed_money");

      const invoices = [...World.sharing([one, two]), named(three, 1500)];
      const id = yield* receive(customerId, "T-1", 3100, [], { invoices });
      assert.deepStrictEqual(sharesOf(yield* viewOf(id)), [1000, 600, 1500]);
      assert.deepStrictEqual(yield* Effect.forEach(ids, statusOf), ["paid", "unpaid", "unpaid"]);
      assert.strictEqual(yield* World.creditOf(customerId), 0);
    }),
  );

  test.effect("is taken once, for unpaid invoices of its customer, and not before it has arrived", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Charles Babbage");
      const mine = yield* invoiceFor(customerId, 1000);
      const theirs = yield* invoiceFor(other, 1000);
      assert.strictEqual(yield* answerOf(receive(customerId, "T-1", 1000, [theirs])), "NotFound");
      assert.strictEqual(
        yield* answerOf(receive(customerId, "T-1", 1000, [mine], { paidOn: on("2025-01-16") })),
        "payment_in_future",
      );
      const answers = yield* Effect.all(
        [answerOf(receive(customerId, "T-1", 1000, [mine])), answerOf(receive(other, "T-1", 1000, [theirs]))],
        { concurrency: "unbounded" },
      );
      assert.sameMembers(answers, ["done", "transactions_reference_taken"]);
      if (answers[0] !== "done") yield* receive(customerId, "T-2", 1000, [mine]);
      assert.strictEqual(yield* answerOf(receive(customerId, "T-3", 1000, [mine])), "invoice_not_unpaid");
    }),
  );

  test.effect("pays the first invoice before the next, and only what is left becomes credit", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const first = yield* invoiceFor(customerId, 10_000);
      const second = yield* invoiceFor(customerId, 8000);
      yield* receive(customerId, "T-1", 15_000, [first, second]);
      World.isWith(yield* World.invoiceNow(first), { status: "paid" });
      World.isWith(yield* World.invoiceNow(second), { status: "unpaid", payable: 8000, paid: 5000 });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      yield* receive(customerId, "T-2", 5000, [second]);
      World.isWith(yield* World.invoiceNow(second), { status: "paid" });
      assert.strictEqual(yield* World.creditOf(customerId), 2000);
    }),
  );

  test.effect("without a number at a bank or a processor gets one that nothing else has", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const first = yield* viewOf(yield* receive(customerId, "", 1000, [], { gateway: "Cash" }));
      const second = yield* viewOf(yield* receive(customerId, "", 1000, [], { gateway: "Cash" }));
      assert.match(first.reference, /^\d{10}$/);
      assert.notStrictEqual(first.reference, second.reference);
      assert.strictEqual(yield* World.creditOf(customerId), 2000);

      const { gateway, paidOn, reference } = first;
      const fee = Amount.zero;
      yield* edit(first.id, { paidOn, gateway, fee, reference: "", note: "In the shop" }).pipe(asStaff);
      World.isWith(yield* viewOf(first.id), { reference, note: "In the shop" });
    }),
  );

  test.effect("that a bank or a processor knows by a number is not entered without it", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const missing = "payment_without_reference";
      assert.strictEqual(yield* answerOf(receive(customerId, "", 1000, [])), missing);
      assert.strictEqual(yield* answerOf(receive(customerId, "", 1000, [], { gateway: "stripe" })), missing);
      assert.strictEqual(yield* answerOf(payOut(customerId, "", 1000, { fromCredit: false })), missing);

      const cash = yield* viewOf(yield* receive(customerId, "", 1000, [], { gateway: "Cash" }));
      const wrong = { paidOn: cash.paidOn, gateway: "stripe", fee: Amount.zero, reference: "", note: "" };
      assert.strictEqual(yield* answerOf(edit(cash.id, wrong).pipe(asStaff)), missing);
    }),
  );

  test.effect("can be for no invoice, as credit or only noted", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const credited = yield* receive(customerId, "T-1", 1000, []);
      const noted = yield* receive(customerId, "T-2", 700, [], { asCredit: false });
      assert.strictEqual(yield* World.creditOf(customerId), 1000);
      World.isWith(yield* viewOf(noted), { credit: 0, refundable: 700 });

      yield* refund(noted, 700);
      assert.strictEqual(yield* World.creditOf(customerId), 1000);
      yield* refund(credited, 400);
      assert.strictEqual(yield* World.creditOf(customerId), 600);
      const { related, ...view } = yield* viewOf(credited);
      World.isWith(view, { credit: 1000, refundable: 600 });
      assert.deepStrictEqual(
        Array.map(related, ({ amount, kind }) => [kind, amount]),
        [["refund", -400]],
      );
      assert.strictEqual(yield* answerOf(refund(credited, 601)), "transactions_refund_limit");
      assert.strictEqual(yield* answerOf(refund(credited, 100, { way: { _tag: "Credit" } })), "amount_exceeds_balance");
      const { entries } = yield* inquiry(ofAccount(customerId)(OwnCredit.list({})));
      assert.deepStrictEqual(
        Array.map(entries, ({ reason }) => reason._tag),
        ["RefundTaken", "Received"],
      );
    }),
  );

  test.effect("goes back from the invoice that is chosen, or first from what none got", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const one = yield* invoiceFor(customerId, 1000);
      const two = yield* invoiceFor(customerId, 2000);
      const id = yield* receive(customerId, "T-1", 3500, [one, two]);
      assert.strictEqual(yield* answerOf(refund(id, 1001, { invoiceId: one })), "transactions_refund_limit");
      yield* refund(id, 400, { invoiceId: one, notify: true });
      World.isWith(yield* World.invoiceNow(one), { status: "paid", payable: 600, paid: 600 });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PaymentRefunded"), 1);

      yield* refund(id, 900);
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      World.isWith(yield* World.invoiceNow(one), { payable: 600 });
      World.isWith(yield* World.invoiceNow(two), { status: "paid", payable: 1600 });
      yield* refund(id, 2200);
      assert.deepStrictEqual(yield* Effect.forEach([one, two], statusOf), ["refunded", "refunded"]);
      assert.strictEqual(yield* answerOf(refund(id, 1)), "transactions_refund_limit");
    }),
  );

  test.effect("can be taken out of the books and noted again under the same name", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const one = yield* invoiceFor(customerId, 1000);
      const two = yield* invoiceFor(customerId, 1500);
      const wrong = yield* receive(customerId, "T-1", 1500, [one]);
      assert.strictEqual(yield* World.creditOf(customerId), 500);
      yield* Payments.strike(wrong);
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      World.isWith(yield* World.invoiceNow(one), { status: "unpaid", paid: 0, paidOn: null });
      const { related, ...view } = yield* viewOf(wrong);
      World.isWith(view, { isStruck: true, refundable: 0 });
      assert.deepStrictEqual(Array.map(related, Struct.get("kind")), ["strike"]);
      assert.strictEqual(yield* answerOf(Payments.strike(wrong)), "amount_exceeds_balance");

      yield* receive(customerId, "T-1", 1500, [two]);
      assert.deepStrictEqual(yield* Effect.forEach([one, two], statusOf), ["unpaid", "paid"]);
      // What was taken out counts neither as income nor as a refund.
      const { total } = yield* inquiry(Reports.income);
      World.isWith(total.month.now, { amount: 1500 });
      const { rows } = yield* inquiry(Reports.view("income", { from: World.begin }));
      assert.deepStrictEqual(
        Array.map(Array.flatten(rows), (cell) =>
          cell._tag === "Money" ? cell.value.amount : cell._tag === "Count" ? cell.value : undefined,
        ),
        [undefined, undefined, 1, 1500, 0, 0, 1500],
      );
    }),
  );

  test.effect("keeps its credit in the books if that was spent", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* receive(customerId, "T-1", 1000, []);
      yield* invoiceFor(customerId, 800);
      assert.strictEqual(yield* World.creditOf(customerId), 200);
      assert.strictEqual(yield* answerOf(Payments.strike(id)), "customers_credit_covers");
      World.isWith(yield* viewOf(id), { isStruck: false, refundable: 200 });
    }),
  );

  test.effect("can be put right, but not its amount, nor what a processor told", () =>
    Effect.gen(function* () {
      yield* World.setRules({ timeZone: "America/New_York" });
      const { id: customerId } = yield* World.addCustomer();
      const invoiceId = yield* invoiceFor(customerId, 1000);
      const id = yield* receive(customerId, "T-1", 1000, [invoiceId], { paidOn: on("2024-12-31") });
      World.isWith(yield* World.invoiceNow(invoiceId), { paidOn: "2024-12-31" });
      const right = { ...transfer, reference: "T-2", paidOn: on("2024-12-30"), note: "Second look" };
      yield* edit(id, right);
      World.isWith(yield* viewOf(id), Struct.omit(right, ["fee"]));
      World.isWith(yield* World.invoiceNow(invoiceId), { paidOn: "2024-12-30" });

      const { read } = yield* Database;
      const other = yield* invoiceFor(customerId, 500);
      yield* World.pay(yield* World.onAccount(customerId, Ledger.invoiceOf(other)), "pi_1");
      const told = yield* read.query.transactions.findFirst({ where: { allocations: { invoiceId: other } } });
      assert(told !== undefined);
      const { fee, gateway, paidOn, reference } = told;
      yield* edit(told.id, { fee, gateway, paidOn, reference, note: "Called" });
      World.isWith(yield* viewOf(told.id), { note: "Called", admin: null });
      const changed = edit(told.id, { fee, gateway, paidOn, reference: "other", note: "" });
      assert.strictEqual(yield* answerOf(changed), "payment_by_processor");
    }),
  );
});

const asNoted: TransactionCorrection = {
  ...transfer,
  reference: "T-1",
  amount: Amount.Positive.make(1000),
  invoices: [],
  asCredit: true,
  notify: false,
};

/** Puts right what was noted of some money, as staff do it, and answers what counts from then on. */
const correct = (id: TransactionId, values: Partial<TransactionCorrection>) =>
  Transactions.correct(id, { ...asNoted, ...values }).pipe(asStaff);

layer(World.layer, { buildPerTest: true })("A payment that was noted wrongly", (test) => {
  test.effect("is taken out and noted anew if it was less, and pays the invoice as before", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const invoiceId = yield* invoiceFor(customerId, 1200);
      const id = yield* receive(customerId, "T-1", 2100, [invoiceId]);
      assert.strictEqual(yield* World.creditOf(customerId), 900);

      const input = { ...asNoted, amount: Amount.Positive.make(1200), invoices: [invoiceId] };
      const foreseen = yield* Transactions.foreseeCorrection(id, input).pipe(asStaff);
      assert.deepStrictEqual(
        Array.map(foreseen, (each): ReadonlyArray<number | string> =>
          each._tag === "Credit" ? [each.from.amount, each.to.amount] : [each._tag],
        ),
        [["Settled"], [900, 0]],
      );
      World.isWith(yield* viewOf(id), { isStruck: false, isCorrectable: true });

      const next = yield* correct(id, input);
      assert.notStrictEqual(next, id);
      World.isWith(yield* viewOf(id), { isStruck: true, isCorrectable: false });
      World.isWith(yield* viewOf(next), { reference: "T-1", credit: 0, isStruck: false });
      assert.deepStrictEqual(sharesOf(yield* viewOf(next)), [1200]);
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      World.isWith(yield* World.invoiceNow(invoiceId), { status: "paid", paid: 1200 });
    }),
  );

  test.effect("goes to another invoice, and the first is owed again", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const wrong = yield* invoiceFor(customerId, 1000);
      const right = yield* invoiceFor(customerId, 1000);
      const id = yield* receive(customerId, "T-1", 1000, [wrong]);
      const values = { invoices: [right] };
      const foreseen = yield* Transactions.foreseeCorrection(id, { ...asNoted, ...values }).pipe(asStaff);
      assert.deepStrictEqual(
        Array.map(foreseen, (each) =>
          each._tag === "Owed" || each._tag === "Settled" ? [each._tag, each.invoice.id] : [each._tag],
        ),
        [
          ["Settled", right],
          ["Owed", wrong],
        ],
      );
      yield* correct(id, values);
      assert.deepStrictEqual(yield* Effect.forEach([wrong, right], statusOf), ["unpaid", "paid"]);
      // As credit it is for neither.
      const [entry] = (yield* inquiry(Transactions.list({ invoiceId: right }))).entries;
      assert(entry !== undefined);
      yield* correct(entry.id, { invoices: [] });
      assert.deepStrictEqual(yield* Effect.forEach([wrong, right], statusOf), ["unpaid", "unpaid"]);
      assert.strictEqual(yield* World.creditOf(customerId), 1000);
    }),
  );

  test.effect("leaves the services alone that it paid for, as they are paid again at once", () =>
    Effect.gen(function* () {
      const { waiting } = yield* World.Outside;
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice: first } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      const { read } = yield* Database;
      const service = Effect.flatMap(
        known(read.query.services.findFirst({ where: { customerId }, columns: { id: true } })),
        ({ id }) => World.serviceNow(id),
      );
      const standing = Effect.map(service, Struct.pick(["status", "nextDue"]));
      const paid = (invoiceId: InvoiceId, reference: string) =>
        World.onAccount(
          customerId,
          Transactions.pay(invoiceId, {
            ...transfer,
            reference,
            amount: Amount.Positive.make(1200),
            notify: false,
          }),
        ).pipe(asStaff);
      const righted = Effect.fnUntraced(function* (id: TransactionId, invoiceId: InvoiceId, reference: string) {
        yield* World.work;
        const before = yield* standing;
        const values = { amount: Amount.Positive.make(1000), invoices: [invoiceId], reference };
        const foreseen = yield* Transactions.foreseeCorrection(id, { ...asNoted, ...values }).pipe(asStaff);
        assert.sameMembers(Array.map(foreseen, Struct.get("_tag")), ["Settled", "Credit"]);
        yield* correct(id, values);
        assert.deepStrictEqual(yield* Ref.get(waiting), []);
        assert.deepStrictEqual(yield* standing, before);
        return before;
      });

      const start = yield* righted(yield* paid(first.id, "first"), first.id, "first");
      assert.deepStrictEqual(start, { status: "active", nextDue: on("2025-02-15") });
      // What was too much has been taken back each time, so that no credit pays the renewal.
      yield* World.liveThrough("2025-02-05");
      const [renewal] = yield* World.unpaid(customerId);
      assert(renewal !== undefined);
      const renewed = yield* righted(yield* paid(renewal.id, "next"), renewal.id, "next");
      assert.deepStrictEqual(renewed, { status: "active", nextDue: on("2025-03-15") });
    }),
  );

  test.effect("leaves more to pay of an invoice that it paid in part", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const invoiceId = yield* invoiceFor(customerId, 2000);
      const id = yield* receive(customerId, "T-1", 900, [invoiceId]);
      const input = { ...asNoted, amount: Amount.Positive.make(500), invoices: [invoiceId] };
      const foreseen = yield* Transactions.foreseeCorrection(id, input).pipe(asStaff);
      assert.deepStrictEqual(
        Array.map(foreseen, (each): ReadonlyArray<number | string> =>
          each._tag === "Settled" ? [each.from.amount, each.to.amount] : [each._tag],
        ),
        [[1100, 1500]],
      );
    }),
  );

  test.effect("stays the same entry if only its day, way or reference was wrong", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const invoiceId = yield* invoiceFor(customerId, 1000);
      const id = yield* receive(customerId, "T-1", 1000, [invoiceId]);
      const next = yield* correct(id, { invoices: [invoiceId], reference: "T-2", note: "Typing error" });
      assert.strictEqual(next, id);
      World.isWith(yield* viewOf(id), { reference: "T-2", note: "Typing error", related: [] });
    }),
  );

  test.effect("keeps what a processor told, and what was paid back in part", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* receive(customerId, "T-1", 1000, []);
      yield* refund(id, 300);
      World.isWith(yield* viewOf(id), { isCorrectable: false });
      const less = correct(id, { amount: Amount.Positive.make(900), invoices: [] });
      assert.strictEqual(yield* answerOf(less), "payment_refunded");

      const invoiceId = yield* invoiceFor(customerId, 5000);
      yield* World.pay(yield* World.onAccount(customerId, Ledger.invoiceOf(invoiceId)), "pi_1");
      const [told] = (yield* inquiry(Transactions.list({ search: "pi_1" }))).entries;
      assert(told !== undefined);
      const { amount, fee, gateway, paidOn, reference } = told;
      const same = { amount: Amount.Positive.make(amount.amount), fee: fee.amount, gateway, paidOn, reference };
      const other = correct(told.id, { ...same, invoices: [] });
      assert.strictEqual(yield* answerOf(other), "payment_by_processor");
      yield* correct(told.id, { ...same, invoices: [invoiceId], note: "Called" });
      World.isWith(yield* viewOf(told.id), { note: "Called", isCorrectable: false });
    }),
  );

  test.effect("is a payout as well, which takes another amount from the credit", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      yield* receive(customerId, "T-1", 1000, []);
      const id = yield* payOut(customerId, "O-1", 600);
      const values = { amount: Amount.Positive.make(200), reference: "O-1" };
      const next = yield* correct(id, values);
      World.isWith(yield* viewOf(next), { kind: "payout", credit: -200 });
      assert.strictEqual(yield* World.creditOf(customerId), 800);
      const noted = yield* correct(next, { ...values, asCredit: false });
      World.isWith(yield* viewOf(noted), { kind: "payout", credit: 0 });
      assert.strictEqual(yield* World.creditOf(customerId), 1000);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What comes of a payment for one invoice", (test) => {
  test.effect("is told before it is noted: the invoice, the charge that is called off, and the credit", () =>
    Effect.gen(function* () {
      yield* World.setRules({ chargeDaysBefore: 0, chargeAgain: null });
      const customer = yield* World.addCustomer();
      yield* World.addPayMethod(customer.id);
      const { id } = yield* World.onAccount(
        customer.id,
        Invoices.raise({
          lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(1000), taxable: false }],
          due: on("2025-01-29"),
          owed: true,
        }),
      );
      const payment = { ...transfer, reference: "T-1", notify: false };
      const foresee = (amount: number) =>
        Effect.map(
          Transactions.foreseePayment(id, { ...payment, amount: Amount.Positive.make(amount) }).pipe(asStaff),
          Array.map((each): ReadonlyArray<number | string> => {
            if (each._tag === "Credit" || each._tag === "Settled") return [each._tag, each.from.amount, each.to.amount];
            return each._tag === "Uncharged" ? [each._tag, each.on] : [each._tag];
          }),
        );
      assert.deepStrictEqual(yield* foresee(400), [["Settled", 1000, 600]]);
      assert.deepStrictEqual(yield* foresee(1200), [
        ["Credit", 0, 200],
        ["Uncharged", "2025-01-29"],
        ["Settled", 1000, 0],
      ]);
      World.isWith(yield* World.invoiceNow(id), { status: "unpaid", paid: 0 });

      yield* World.onAccount(customer.id, Transactions.pay(id, { ...payment, amount: Amount.Positive.make(1200) }));
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paid: 1000 });
      assert.strictEqual(yield* World.creditOf(customer.id), 200);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A payout", (test) => {
  test.effect("takes credit if there is enough, and gives it back when it is taken out of the books", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      yield* receive(customerId, "T-1", 1000, []);
      assert.strictEqual(yield* answerOf(payOut(customerId, "O-1", 1001)), "customers_credit_covers");
      const id = yield* payOut(customerId, "O-1", 600);
      assert.strictEqual(yield* World.creditOf(customerId), 400);
      World.isWith(yield* viewOf(id), { kind: "payout", credit: -600, refundable: 0 });
      assert.strictEqual(yield* answerOf(refund(id, 100)), "transactions_refund_limit");
      yield* Payments.strike(id);
      assert.strictEqual(yield* World.creditOf(customerId), 1000);
      yield* payOut(customerId, "O-1", 5000, { fromCredit: false });
      assert.strictEqual(yield* World.creditOf(customerId), 1000);
      const { total } = yield* inquiry(Reports.income);
      World.isWith(total.month.now, { amount: -4000 });
    }),
  );
});

layer(Mail.layer, { buildPerTest: true })("The mail about money that staff enter", (test) => {
  test.effect("says once what has arrived, which invoices it has paid, and what the credit is now", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const invoices = [yield* invoiceFor(customerId, 1000), yield* invoiceFor(customerId, 2000)];
      yield* Mail.send;
      yield* Mail.clear;
      yield* receive(customerId, "T-1", 3500, invoices, { notify: true });
      yield* Mail.send;
      const { subject, text } = yield* Mail.onlyLetter;
      const [first, second] = yield* Effect.forEach(invoices, World.invoiceNow);
      const paid = `${first?.number} and ${second?.number}`;
      assert.strictEqual(subject, `Payment received: US$35.00 for ${paid}`);
      for (const said of [`Invoices: ${paid}`, "Reference: T-1", "Credit now: US$5.00"]) assert.include(text, said);
    }),
  );

  test.effect("goes to nobody if staff do not want it, or have struck out what they entered", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const invoice = yield* invoiceFor(customerId, 1000);
      yield* Mail.send;
      yield* Mail.clear;
      yield* receive(customerId, "T-1", 1000, [invoice]);
      yield* Payments.strike(yield* receive(customerId, "T-2", 500, [], { notify: true }));
      yield* Mail.send;
      assert.deepStrictEqual(yield* Mail.letters, []);
    }),
  );

  test.effect("says what was paid to the customer", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      yield* receive(customerId, "T-1", 1000, []);
      yield* payOut(customerId, "O-1", 600, { notify: true });
      yield* Mail.send;
      const { subject, text } = yield* Mail.onlyLetter;
      assert.strictEqual(subject, "Payment to you: US$6.00");
      assert.include(text, "Credit now: US$4.00");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The database", (test) => {
  test.effect("keeps what is written about money, and shares no more than there is", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Charles Babbage");
      const invoiceId = yield* invoiceFor(customerId, 5000);
      const theirs = yield* invoiceFor(other, 5000);
      const transactionId = yield* receive(customerId, "T-1", 1000, [], { asCredit: false });
      const share = (to: InvoiceId, amount: number) =>
        operation(
          Writer.use((writer) =>
            writer
              .insert(tables.allocations)
              .values({ transactionId, invoiceId: to, amount: Amount.Amount.make(amount) }),
          ),
        );
      for (const broken of [share(invoiceId, 1001), share(invoiceId, -1), share(theirs, 500)]) {
        assert.isTrue((yield* Effect.exit(broken))._tag === "Failure");
      }
      const change = operation(
        Writer.use((writer) => writer.update(tables.transactions).set({ amount: Amount.Amount.make(2000) })),
      );
      assert.isTrue((yield* Effect.exit(change))._tag === "Failure");
      yield* share(invoiceId, 1000);
      World.isWith(yield* World.invoiceNow(invoiceId), { paid: 1000 });
    }),
  );
});

const references = (filter: TransactionFilter) =>
  Effect.map(inquiry(Transactions.list(filter)), ({ entries }) => Array.map(entries, Struct.get("reference")));

layer(World.layer, { buildPerTest: true })("The list of money that moved", (test) => {
  test.effect("is narrowed down by day, way, direction, customer and invoice, and its sums are those of its rows", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const kiku = yield* World.addCustomer("Kikunae Ikeda", { currency: CurrencyCode.make("JPY") });
      const invoice = yield* invoiceFor(ada.id, 1000);
      yield* invoiceFor(ada.id, 1000);
      const paid = yield* receive(ada.id, "T-1", 1500, [invoice], { fee: Amount.Price.make(30) });
      yield* receive(kiku.id, "T-2", 5000, [], { gateway: "Cash", paidOn: on("2025-01-10") });
      yield* refund(paid, 200, { invoiceId: invoice });
      yield* payOut(ada.id, "P-1", 100);
      // What never moved is in the list, and comes to nothing.
      yield* World.onAccount(
        ada.id,
        Effect.flatMap(Ledger.movementOf(yield* receive(ada.id, "Mistake", 700, [])), (wrong) => Ledger.strike(wrong)),
      ).pipe(asStaff);

      const { number } = yield* World.invoiceNow(invoice);
      const filters: ReadonlyArray<readonly [TransactionFilter, ReadonlyArray<string>]> = [
        [{}, ["Mistake", "Mistake", "P-1", "back 200", "T-2", "T-1"]],
        [{ direction: "in" }, ["Mistake", "Mistake", "T-2", "T-1"]],
        [{ direction: "out" }, ["P-1", "back 200"]],
        [{ gateway: "Cash" }, ["T-2"]],
        [{ from: on("2025-01-11") }, ["Mistake", "Mistake", "P-1", "back 200", "T-1"]],
        [{ until: on("2025-01-14") }, ["T-2"]],
        [{ customerId: kiku.id }, ["T-2"]],
        [{ search: "ikeda" }, ["T-2"]],
        [{ search: number ?? "" }, ["back 200", "T-1"]],
        [{ search: "t-1" }, ["T-1"]],
        [{ invoiceId: invoice, direction: "out" }, ["back 200"]],
        [{ search: "nothing" }, []],
      ];
      for (const [filter, expected] of filters) {
        const { entries } = yield* inquiry(Transactions.list(filter));
        assert.deepStrictEqual(Array.map(entries, Struct.get("reference")), expected);
        const sums = yield* inquiry(Transactions.sums(filter));
        // Each currency has its own, and what came in less what went out is what the rows come to.
        const byCurrency = Array.groupBy(entries, ({ amount }) => amount.currency.code);
        assert.sameMembers(
          Array.map(sums, ({ received }) => received.currency.code),
          Struct.keys(byCurrency),
        );
        for (const { fees, paidOut, received } of sums) {
          const rows = byCurrency[received.currency.code] ?? [];
          assert.strictEqual(
            Amount.subtract(received.amount, paidOut.amount),
            Amount.sumAll(Array.map(rows, ({ amount }) => amount.amount)),
          );
          assert.strictEqual(fees.amount, Amount.sumAll(Array.map(rows, ({ fee }) => fee.amount)));
        }
      }
      assert.deepStrictEqual(yield* inquiry(Transactions.sums({ customerId: ada.id })), [
        { received: World.dollars(1500), paidOut: World.dollars(300), fees: World.dollars(30) },
      ]);
      assert.deepStrictEqual(yield* references({ before: paid }), []);
    }),
  );
});
