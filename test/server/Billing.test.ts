import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Redacted, Ref, Schema, Struct } from "effect";

import { Amount, Positive } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId, PayMethodId } from "#domain/Ids";
import { type InvoiceInput, InvoiceView, type StaffInvoiceFilter, StaffInvoiceView } from "#domain/Invoices";
import type { TransactionFilter, Way } from "#domain/Payments";
import { Rate } from "#domain/Rate";
import { CurrencyCode } from "#domain/Text";
import { computer } from "#plugin/Testing";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as InvoiceList from "#server/InvoiceList";
import * as Invoices from "#server/Invoices";
import { ModuleError } from "#server/modules/ModuleError";
import { first, inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnInvoices from "#server/OwnInvoices";
import * as Payments from "#server/Payments";
import * as PaymentTokens from "#server/security/PaymentTokens";
import * as Transactions from "#server/Transactions";
import * as Worker from "#server/Worker";

import { addAdmin, answerOf, asAdmin, telling } from "../support/desk.ts";
import * as World from "../support/world.ts";

const positive = (amount: number) => Positive.make(amount);

const input = (amount: number, values: Partial<InvoiceInput> = {}): InvoiceInput => ({
  due: CalendarDate.make("2025-02-01"),
  notes: "",
  lines: [{ description: "Work by hand", amount: Amount.make(amount), taxable: true }],
  ...values,
});

const draft = (customerId: CustomerId, amount: number) => World.onAccount(customerId, Billing.write(input(amount)));

/** An invoice that staff have written and sent. */
const invoiceFor = Effect.fnUntraced(function* (customerId: CustomerId, amount: number) {
  const id = yield* draft(customerId, amount);
  yield* World.onAccount(customerId, Invoices.publish(id, true));
  return id;
});

const listFor = (customerId: CustomerId) =>
  Effect.map(inquiry(ofAccount(customerId)(OwnInvoices.list({}))), ({ entries }) =>
    Array.map(entries, Struct.get("id")),
  );
const found = (filter: StaffInvoiceFilter) =>
  Effect.map(inquiry(InvoiceList.list(filter)), ({ entries }) => Array.map(entries, Struct.get("id")));

const viewFor = (customerId: CustomerId, id: InvoiceId) => inquiry(ofAccount(customerId)(Billing.view(id)));
const staffView = (id: InvoiceId) => inquiry(Billing.staffView(id));

const grant = (customerId: CustomerId, amount: number) =>
  World.onAccount(customerId, Billing.adjustCredit({ amount: Amount.make(amount), note: "For the trouble" }));

const note = (id: InvoiceId, amount: number, reference: string) =>
  operation(
    Billing.withOwnerOf(id)(
      Billing.notePayment(id, {
        gateway: "Cheque",
        reference,
        amount: positive(amount),
        fee: Amount.make(0),
        note: "Came by post",
        paidOn: World.begin,
      }),
    ),
  );

const cancel = (id: InvoiceId, time: "rebilled" | "waived" | null = null) =>
  operation(Billing.withOwnerOf(id)(Billing.cancel(id, { time, reason: "" })));

const remove = (id: InvoiceId) => operation(Billing.withOwnerOf(id)(Billing.removeDraft(id)));

const refund = (id: InvoiceId, amount: number, way: Way) =>
  Effect.gen(function* () {
    const { payments } = yield* staffView(id);
    const payment = yield* known(Effect.succeed(payments[0]));
    return yield* Payments.refund(payment.id, { amount: positive(amount), way, reason: "", notify: false });
  });

const addMethod = (customerId: CustomerId, token: string, isDefault = false) =>
  operation(
    Effect.flatMap(PaymentTokens.stored(Redacted.make(token)), (stored) =>
      Writer.use((writer) =>
        known(
          first(
            writer
              .insert(tables.payMethods)
              .values({ customerId, gateway: "stripe", ...stored, label: token, isDefault })
              .returning({ id: tables.payMethods.id }),
          ),
        ),
      ),
    ),
  );

const activityTags = Effect.gen(function* () {
  const { read } = yield* Database;
  const all = yield* read.query.activities.findMany({ orderBy: { id: "asc" } });
  return Array.map(all, ({ activity }) => activity._tag);
});

layer(World.layer, { buildPerTest: true })("Invoices", (test) => {
  test.effect("are shown with who, what, taxes and the ways to pay", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "Example Ltd", taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.taxRules).values({ name: { en: "VAT" }, level: 1, rate: Rate.make(20_000) }),
        ),
      );
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* invoiceFor(customerId, 1000);
      yield* grant(customerId, 300);
      yield* note(id, 200, "cheque-1");

      const view = yield* viewFor(customerId, id);
      World.isWith(view, { status: "unpaid", subtotal: 1000, paid: 200, credit: 0, taxInclusive: false, notes: "" });
      assert.deepStrictEqual(view.total, World.dollars(1200));
      assert.deepStrictEqual(view.balance, World.dollars(1000));
      assert.strictEqual(view.seller.name, "Example Ltd");
      assert.strictEqual(view.buyer.name, "Ada Lovelace");
      World.isWith(view.lines[0], { description: "Work by hand", amount: 1000 });
      World.isWith(view.taxes[0], { name: "VAT", amount: 200 });
      World.isWith(view.payments[0], { gateway: "Cheque", reference: "cheque-1", amount: 200 });
      const { gateways, ...ways } = view.ways ?? { gateways: [] };
      assert.deepStrictEqual(ways, { payMethods: [], credit: Amount.make(300) });
      assert.deepStrictEqual(
        Array.map(gateways, ({ gateway, name, pay }) => ({ gateway, name, pay: pay.en })),
        [{ gateway: "stripe", name: {}, pay: "Pay by card or bank account" }],
      );
      const forStaff = yield* staffView(id);
      World.isWith(forStaff.payments[0], { note: "Came by post", refundable: 200 });

      // What staff noted about a payment is not for the customer.
      const sent = yield* Schema.encodeEffect(Schema.fromJsonString(Schema.toCodecJson(InvoiceView)))(view);
      assert.notInclude(sent, "Came by post");
      const sentToStaff = yield* Schema.encodeEffect(Schema.fromJsonString(Schema.toCodecJson(StaffInvoiceView)))(
        forStaff,
      );
      assert.include(sentToStaff, "Came by post");
    }),
  );

  test.effect("are seen by nobody else, and as drafts only by staff", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const id = yield* draft(ada.id, 1000);
      assert.strictEqual(yield* answerOf(viewFor(ada.id, id)), "NotFound");
      assert.deepStrictEqual(yield* listFor(ada.id), []);
      World.isWith(yield* staffView(id), { status: "draft", number: null, ways: null });

      yield* operation(Billing.withOwnerOf(id)(Invoices.publish(id, true)));
      World.isWith(yield* viewFor(ada.id, id), { status: "unpaid" });
      assert.deepStrictEqual(yield* listFor(ada.id), [id]);
      assert.strictEqual(yield* answerOf(viewFor(grace.id, id)), "NotFound");
      assert.deepStrictEqual(yield* listFor(grace.id), []);
      assert.strictEqual(yield* answerOf(World.onAccount(grace.id, Billing.payFromCredit(id))), "NotFound");
      assert.strictEqual(
        yield* answerOf(Payments.checkout({ customerId: grace.id, id }, "stripe", computer)),
        "NotFound",
      );
    }),
  );

  test.effect("are found by status, day and customer", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper 100%");
      const one = yield* invoiceFor(ada.id, 1000);
      const two = yield* invoiceFor(grace.id, 2000);
      yield* note(two, 2000, "cheque-1");
      assert.deepStrictEqual(yield* found({}), [two, one]);
      assert.deepStrictEqual(yield* found({ status: "unpaid", lateBy: 0 }), []);
      yield* World.setDay("2025-02-01");
      assert.deepStrictEqual(yield* found({ status: "unpaid", lateBy: 0 }), [one]);
      assert.deepStrictEqual(yield* found({ status: "unpaid", lateBy: 1 }), []);
      assert.deepStrictEqual(yield* found({ customerId: grace.id }), [two]);
      const { entries } = yield* inquiry(InvoiceList.list({ customerId: grace.id }));
      World.isWith(entries[0]?.balance, { amount: 0 });
    }),
  );

  test.effect("are written by staff, changed until they are issued, and sent again", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* draft(customerId, 1000);
      const other = yield* draft(customerId, 500);
      const line = (yield* staffView(id)).lines[0];
      const otherLine = (yield* staffView(other)).lines[0];
      assert(line !== undefined && otherLine !== undefined);
      const edit = (lines: ReadonlyArray<InvoiceInput["lines"][number] & { readonly id?: typeof line.id }>) =>
        operation(Billing.withOwnerOf(id)(Billing.edit(id, { ...input(0), notes: "Thank you", lines })));
      const fresh = { description: "Travel", amount: Amount.make(250), taxable: false };

      assert.strictEqual(yield* answerOf(edit([{ ...fresh, id: otherLine.id }])), "NotFound");
      assert.strictEqual(yield* answerOf(edit([{ ...fresh, amount: Amount.make(-1) }])), "invoices_total");
      yield* edit([{ id: line.id, description: "Work", amount: Amount.make(800), taxable: true }, fresh]);
      World.isWith(yield* staffView(id), { subtotal: 1050, notes: "Thank you", status: "draft" });
      const resend = operation(Billing.withOwnerOf(id)(Billing.resend(id)));
      assert.strictEqual(yield* answerOf(resend), "invoices_transition");
      assert.strictEqual(yield* answerOf(note(id, 10, "early")), "invoice_not_unpaid");

      const publish = operation(Billing.withOwnerOf(id)(Invoices.publish(id, true)));
      assert.deepStrictEqual(yield* telling(publish), ["InvoiceCreated to Customer"]);
      assert.strictEqual(yield* answerOf(publish), "invoice_not_draft");
      assert.deepStrictEqual(yield* telling(resend), ["InvoiceCreated to Customer"]);
      yield* note(id, 1050, "cheque-1");
      assert.deepStrictEqual(yield* telling(resend), ["InvoicePaid to Customer"]);
      assert.strictEqual(yield* answerOf(edit([fresh])), "invoices_final");
      assert.strictEqual(yield* answerOf(cancel(id)), "invoice_not_unpaid");
    }),
  );

  test.effect("are deleted while they are drafts, and stay once they are issued", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* draft(customerId, 1000);
      yield* remove(id);
      assert.strictEqual(yield* answerOf(staffView(id)), "NotFound");
      const activities = yield* Database.use(({ read }) => read.query.activities.findMany({ where: { customerId } }));
      assert.deepInclude(Array.map(activities, Struct.get("activity")), {
        _tag: "DraftDeleted",
        total: World.dollars(1000),
      });

      // Not even a cancelled one goes, as its number is in the books.
      const issued = yield* invoiceFor(customerId, 500);
      assert.strictEqual(yield* answerOf(remove(issued)), "invoices_stay");
      yield* cancel(issued);
      assert.strictEqual(yield* answerOf(remove(issued)), "invoices_stay");
      const around = operation(
        Writer.use((writer) => writer.delete(tables.invoices).where(eq(tables.invoices.id, issued))),
      );
      assert.notStrictEqual(yield* answerOf(around), "done");
      assert.deepStrictEqual(yield* listFor(customerId), [issued]);
    }),
  );
});

/** A service that has been renewed, with the invoice for its next month. */
const renewed = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const service = yield* World.running(customerId, plan);
  yield* World.liveThrough("2025-02-08");
  const [invoice] = yield* World.unpaid(customerId);
  assert(invoice !== undefined);
  return { customerId, service, invoice };
});

layer(World.layer, { buildPerTest: true })("An invoice for a time", (test) => {
  test.effect("is cancelled only with a word on what becomes of that time", () =>
    Effect.gen(function* () {
      const { invoice } = yield* renewed;
      World.isWith((yield* staffView(invoice.id)).lines[0], { coversTime: true, standing: "billed" });
      assert.strictEqual(yield* answerOf(cancel(invoice.id)), "invoice_covers_time");
      World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid" });
    }),
  );

  test.effect("that is waived leaves the customer the time, and the next one is billed", () =>
    Effect.gen(function* () {
      const { customerId, invoice, service } = yield* renewed;
      yield* cancel(invoice.id, "waived");
      const view = yield* staffView(invoice.id);
      World.isWith(view, { status: "cancelled" });
      World.isWith(view.lines[0], { standing: "waived", credited: 1000 });
      World.isWith(yield* World.serviceNow(service.id), { status: "active", nextDue: "2025-03-15" });
      yield* World.liveThrough("2025-02-28");
      assert.lengthOf(yield* World.unpaid(customerId), 0);
      World.isWith(yield* World.serviceNow(service.id), { status: "active" });
      yield* World.liveThrough("2025-03-10");
      const [next] = yield* World.unpaid(customerId);
      World.isWith(next?.items[0], { periodStart: "2025-03-15", amount: 1000 });
      assert.include(yield* activityTags, "CreditNoteIssued");
    }),
  );

  test.effect("that is waived lifts the suspension for that debt", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suspendAfter: 3 });
      const { invoice, service } = yield* renewed;
      yield* World.liveThrough("2025-02-25");
      World.isWith(yield* World.serviceNow(service.id), { status: "suspended" });
      yield* cancel(invoice.id, "waived");
      yield* World.work;
      World.isWith(yield* World.serviceNow(service.id), { status: "active", nextDue: "2025-03-15" });
    }),
  );

  test.effect("that is billed again comes back once, whatever was invoiced after it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ suspendAfter: null, terminateAfter: null });
      const { customerId, invoice } = yield* renewed;
      yield* World.liveThrough("2025-03-10");
      assert.lengthOf(yield* World.unpaid(customerId), 2);
      yield* cancel(invoice.id, "rebilled");
      yield* World.liveThrough("2025-03-11");
      yield* World.liveThrough("2025-03-12");
      const open = yield* World.unpaid(customerId);
      const starts = Array.flatMap(open, ({ items }) => Array.map(items, Struct.get("periodStart")));
      assert.deepStrictEqual(starts, [CalendarDate.make("2025-03-15"), CalendarDate.make("2025-02-15")]);
    }),
  );

  test.effect("that was paid is billed again if staff set back the day", () =>
    Effect.gen(function* () {
      const { customerId, invoice, service } = yield* renewed;
      yield* World.pay(invoice, "renewal");
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.services)
            .set({ nextDue: CalendarDate.make("2025-02-15"), nextInvoice: CalendarDate.make("2025-02-15") })
            .where(eq(tables.services.id, service.id)),
        ),
      );
      yield* World.liveThrough("2025-02-09");
      const [again] = yield* World.unpaid(customerId);
      World.isWith(again?.items[0], { periodStart: "2025-02-15", amount: 1000 });
    }),
  );

  test.effect("has the time billed again whose line is taken off a proforma", () =>
    Effect.gen(function* () {
      yield* World.setRules({ proformaNumbers: { format: "PF-{NUMBER}", restarts: "never" } });
      const { customerId, invoice } = yield* renewed;
      yield* operation(Billing.withOwnerOf(invoice.id)(Billing.edit(invoice.id, input(700))));
      yield* World.liveThrough("2025-02-09");
      const open = yield* World.unpaid(customerId);
      assert.deepStrictEqual(Array.map(open, Struct.get("total")), [Amount.make(700), Amount.make(1000)]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Customers pay", (test) => {
  test.effect("from their credit as far as it reaches, and the rest otherwise", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* invoiceFor(customerId, 1000);
      const useCredit = World.onAccount(customerId, Billing.payFromCredit(id));
      assert.strictEqual(yield* answerOf(useCredit), "amount_exceeds_credit");
      yield* grant(customerId, 400);
      yield* useCredit;
      World.isWith(yield* viewFor(customerId, id), { status: "unpaid", credit: 400 });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      yield* note(id, 700, "cheque-1");
      World.isWith(yield* viewFor(customerId, id), { status: "paid", balance: World.dollars(0), ways: null });
      assert.strictEqual(yield* World.creditOf(customerId), 100);
      assert.strictEqual(yield* answerOf(useCredit), "invoice_not_unpaid");
    }),
  );

  test.effect("with as much credit as they have read, or with none if it is no longer there", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      yield* World.setRules({ applyCredit: false });
      const id = yield* invoiceFor(customerId, 1000);
      yield* grant(customerId, 400);
      const use = (amount: number) => World.onAccount(customerId, Billing.useCredit(id, Amount.make(amount)));
      assert.strictEqual(yield* answerOf(use(500)), "amount_exceeds_credit");
      World.isWith(yield* viewFor(customerId, id), { credit: 0, balance: World.dollars(1000) });
      yield* use(300);
      World.isWith(yield* viewFor(customerId, id), { status: "unpaid", credit: 300, balance: World.dollars(700) });
      assert.strictEqual(yield* World.creditOf(customerId), 100);
    }),
  );

  test.effect("twice without losing anything, but a payment counts once", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* invoiceFor(customerId, 1000);
      const answers = yield* Effect.all(
        [answerOf(note(id, 1000, "one")), answerOf(note(id, 1000, "one")), answerOf(note(id, 1000, "two"))],
        { concurrency: "unbounded" },
      );
      assert.sameMembers(answers, ["done", "done", "transactions_reference_taken"]);
      World.isWith(yield* staffView(id), { status: "paid", paid: 2000 });
      assert.strictEqual(yield* World.creditOf(customerId), 1000);
    }),
  );

  test.effect("with a payment method that the processor kept", () =>
    Effect.gen(function* () {
      const { calls, trouble } = yield* World.Outside;
      const { id: customerId } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const id = yield* invoiceFor(customerId, 1000);
      const { id: card } = yield* addMethod(customerId, "card");
      const { id: hers } = yield* addMethod(grace.id, "other");
      const pay = (method: PayMethodId) => Payments.pay({ customerId, id }, method);

      assert.strictEqual(yield* answerOf(pay(hers)), "NotFound");
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "Insufficient funds." }));
      const answer = yield* Effect.flip(pay(card));
      World.isWith(answer, { rule: "payment_declined" });
      assert.notInclude(Struct.keys(answer), "detail");
      assert.include(yield* activityTags, "ChargeFailed");
      yield* Ref.set(trouble, undefined);

      const before = (yield* Ref.get(calls)).length;
      const charge = Worker.handle({ _tag: "Charge", invoiceId: id }, 1);
      yield* Effect.all([Effect.exit(pay(card)), Effect.exit(charge)], { concurrency: "unbounded" });
      yield* Effect.exit(pay(card));
      assert.strictEqual((yield* Ref.get(calls)).length, before + 1);
      World.isWith(yield* viewFor(customerId, id), { status: "paid", paid: 1000 });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
    }),
  );

  test.effect("by bank transfer, for which they read the number and the amount", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* invoiceFor(customerId, 1000);
      const begin = Payments.checkout({ customerId, id }, "banktransfer", computer);
      assert.strictEqual(yield* answerOf(begin), "gateway_disabled");
      const text = { en: "Pay to DE02 1203 0000 0000 2020 51." };
      yield* Payments.saveGateway({ name: "banktransfer", enabled: true, settings: { instructions: text } });
      const { number } = yield* World.invoiceNow(id);
      yield* note(id, 100, "cheque-1");
      assert.deepStrictEqual(yield* begin, {
        _tag: "Instructions",
        text,
        number: number ?? "",
        amount: World.dollars(900),
      });
      const ways = (yield* viewFor(customerId, id)).ways?.gateways ?? [];
      assert.deepStrictEqual(Array.map(ways, Struct.get("gateway")), ["banktransfer", "stripe"]);
    }),
  );

  test.effect("for credit, which cannot be bought with credit", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      yield* grant(customerId, 5000);
      const id = yield* World.onAccount(customerId, Billing.buyCredit({ amount: positive(2000) }));
      const debit = { lines: [{ description: "Work", amount: positive(100), taxable: true }], reason: "Work" };
      const add = Billing.debit(id, { ...debit, due: CalendarDate.make("2025-02-01"), notify: false });
      assert.strictEqual(yield* answerOf(operation(Billing.withOwnerOf(id)(add))), "invoice_sells_credit");
      World.isWith((yield* viewFor(customerId, id)).ways ?? undefined, { credit: 0 });
      assert.strictEqual(
        yield* answerOf(World.onAccount(customerId, Billing.payFromCredit(id))),
        "amount_exceeds_credit",
      );
      yield* note(id, 2000, "cheque-1");
      assert.strictEqual(yield* World.creditOf(customerId), 7000);
      assert.deepStrictEqual((yield* viewFor(customerId, id)).balance, World.dollars(0));
    }),
  );

  test.effect("for credit that staff invoice, which the limits of customers do not bind, with a mail", () =>
    Effect.gen(function* () {
      yield* World.setRules({ creditMaximum: positive(1000), creditNeedsOrder: true });
      const { id: customerId } = yield* World.addCustomer();
      const invoice = yield* World.onAccount(customerId, Invoices.sellCredit(Amount.make(5000), true));
      assert.strictEqual(invoice.status, "unpaid");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), 1);
      yield* note(invoice.id, 5000, "cheque-2");
      assert.strictEqual(yield* World.creditOf(customerId), 5000);
    }),
  );

  test.effect("for as much credit as the operator allows, in the currency of the customer", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        creditMinimum: positive(1000),
        creditMaximum: positive(4000),
        creditLimit: positive(6000),
        creditNeedsOrder: true,
      });
      const { id: customerId } = yield* World.addCustomer("Aiko", { currency: CurrencyCode.make("JPY") });
      const buy = (amount: number) => World.onAccount(customerId, Billing.buyCredit({ amount: positive(amount) }));
      const offered = Effect.map(inquiry(ofAccount(customerId)(Billing.creditList({}))), Struct.get("offer"));
      World.isWith(yield* offered, { lacksOrder: true });
      assert.strictEqual(yield* answerOf(buy(2000)), "credit_needs_order");
      const productId = yield* World.addProduct({ prices: {}, values: { payType: "free" } });
      yield* World.order(customerId, { products: [{ ...World.cartProduct(productId), cycle: "free" }] });
      yield* World.work;

      // A dollar is 150 yen.
      assert.deepStrictEqual(yield* offered, { minimum: positive(1500), maximum: positive(6000), lacksOrder: false });
      assert.strictEqual(yield* answerOf(buy(1499)), "credit_below_minimum");
      assert.strictEqual(yield* answerOf(buy(6001)), "credit_above_maximum");
      const id = yield* buy(6000);
      // What is ordered counts before it is paid, and no less after that.
      World.isWith(yield* offered, { maximum: 3000 });
      assert.strictEqual(yield* answerOf(buy(3001)), "credit_above_maximum");
      yield* World.pay(yield* World.invoiceNow(id), "cheque-1");
      World.isWith(yield* offered, { maximum: 3000 });
      // Nothing else that becomes credit is limited.
      yield* grant(customerId, 10_000);
      World.isWith(yield* offered, { maximum: 0 });
    }),
  );

  test.effect("with the method they prefer, until they remove it", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { id: customerId } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const { id: one } = yield* addMethod(customerId, "one", true);
      const { id: two } = yield* addMethod(customerId, "two");
      const { id: hers } = yield* addMethod(grace.id, "hers", true);
      const methods = Effect.map(inquiry(ofAccount(customerId)(Payments.methods)), (all) =>
        Array.map(all, ({ id, isDefault }) => [id, isDefault]),
      );
      const prefer = (id: PayMethodId) => World.onAccount(customerId, Payments.prefer(id));

      assert.deepStrictEqual(yield* methods, [
        [one, true],
        [two, false],
      ]);
      assert.strictEqual(yield* answerOf(prefer(hers)), "NotFound");
      assert.strictEqual(yield* answerOf(Payments.forget(customerId, hers)), "NotFound");
      yield* prefer(two);
      assert.deepStrictEqual(yield* methods, [
        [two, true],
        [one, false],
      ]);
      yield* Payments.forget(customerId, two);
      assert.deepStrictEqual(yield* methods, [[one, true]]);
      yield* World.work;
      assert.include(yield* Ref.get(calls), "forget two");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Money goes back", (test) => {
  /** An invoice that was paid through a processor. */
  const paidByCard = Effect.gen(function* () {
    const { id: customerId } = yield* World.addCustomer();
    const id = yield* invoiceFor(customerId, 1000);
    yield* Payments.returned(id, "stripe", { session: "session-1" });
    return { customerId, id };
  });

  test.effect("in each way, but never more than was paid", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* paidByCard;
      yield* refund(id, 300, { _tag: "Credit" });
      assert.strictEqual(yield* World.creditOf(customerId), 300);
      World.isWith((yield* staffView(id)).payments[0], { refundable: 1000 });
      yield* refund(id, 200, { _tag: "External", reference: "transfer-1" });
      assert.strictEqual(
        yield* answerOf(refund(id, 100, { _tag: "External", reference: "transfer-1" })),
        "transactions_reference_taken",
      );
      yield* Effect.forEach(
        [{ _tag: "Credit" }, { _tag: "Gateway" }, { _tag: "External", reference: "transfer-2" }] as const,
        (way) =>
          Effect.gen(function* () {
            assert.strictEqual(yield* answerOf(refund(id, 801, way)), "transactions_refund_limit", way._tag);
          }),
      );
      assert.isTrue((yield* refund(id, 800, { _tag: "Gateway" })).isBooked);
      World.isWith(yield* staffView(id), { status: "refunded", paid: 0, credit: 0 });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
    }),
  );

  test.effect("once, when two ask at the same time", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* paidByCard;
      const answers = yield* Effect.all(
        Array.map(
          [{ _tag: "Gateway" }, { _tag: "External", reference: "transfer-1" }, { _tag: "Credit" }] as const,
          // Whoever comes while another refund is under way is told so, and asks again.
          (way) =>
            answerOf(refund(id, 700, way)).pipe(
              Effect.repeat({ while: (answer) => answer === "action_in_progress" }),
              Effect.map((answer) => ({ way: way._tag, answer })),
            ),
        ),
        { concurrency: "unbounded" },
      );
      // What became credit first can still be paid out, but only one of the others can have it.
      const made = Array.filter(answers, ({ answer }) => answer === "done");
      const leaving = Array.filter(made, ({ way }) => way !== "Credit");
      assert.isNotEmpty(made);
      assert.isAtMost(leaving.length, 1);
      const { paid, credit } = yield* staffView(id);
      assert.strictEqual(paid + credit + (yield* World.creditOf(customerId)), 1000 - 700 * leaving.length);
    }),
  );

  test.effect("only as far as it was not spent meanwhile", () =>
    Effect.gen(function* () {
      const { calls } = yield* World.Outside;
      const { customerId, id } = yield* paidByCard;
      yield* refund(id, 1000, { _tag: "Credit" });
      const next = yield* invoiceFor(customerId, 600);
      World.isWith(yield* staffView(next), { status: "paid", credit: 600 });
      World.isWith((yield* staffView(id)).payments[0], { refundable: 400 });
      const before = (yield* Ref.get(calls)).length;
      assert.strictEqual(yield* answerOf(refund(id, 500, { _tag: "Gateway" })), "amount_exceeds_credit");
      assert.strictEqual((yield* Ref.get(calls)).length, before);
      yield* refund(id, 400, { _tag: "Gateway" });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The credit of a customer", (test) => {
  test.effect("is changed by staff for a reason, and never below nothing", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const admin = yield* addAdmin("Grete");
      yield* grant(customerId, 500).pipe(asAdmin(admin));
      assert.strictEqual(yield* answerOf(grant(customerId, -501)), "customers_credit_covers");
      yield* grant(customerId, -200);

      const read = ofAccount(customerId);
      const forStaff = yield* inquiry(read(Billing.staffCreditList({})));
      assert.deepStrictEqual(Array.map(forStaff.entries, Struct.get("admin")), [null, "Grete"]);
      const own = yield* inquiry(read(Billing.creditList({})));
      assert.deepStrictEqual(
        Array.map(own.entries, ({ amount }) => amount),
        [World.dollars(-200), World.dollars(500)],
      );
      assert.deepStrictEqual(own.balance, World.dollars(300));
      World.isWith(own.entries[0]?.reason, { _tag: "Adjusted", note: "For the trouble" });
      assert.notInclude(Struct.keys(own.entries[0] ?? {}), "admin");
    }),
  );
});

const moved = (filter: TransactionFilter) =>
  Effect.map(inquiry(Transactions.list(filter)), ({ entries }) =>
    Array.map(entries, ({ amount, customer, reference }) => [
      reference,
      amount.amount,
      amount.currency.code,
      customer.name,
    ]),
  );

layer(World.layer, { buildPerTest: true })("The list of payments", (test) => {
  test.effect("tells what came in and went out, in the currency of each customer", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const kiku = yield* World.addCustomer("Kikunae Ikeda", { currency: CurrencyCode.make("JPY") });
      const one = yield* invoiceFor(ada.id, 1000);
      const two = yield* invoiceFor(kiku.id, 5000);
      yield* note(one, 1000, "cheque-1");
      yield* note(two, 5000, "cheque-2");
      yield* refund(one, 400, { _tag: "External", reference: "transfer-1" });
      const back = ["transfer-1", -400, "USD", "Ada Lovelace"];
      const yen = ["cheque-2", 5000, "JPY", "Kikunae Ikeda"];
      const dollars = ["cheque-1", 1000, "USD", "Ada Lovelace"];
      assert.deepStrictEqual(yield* moved({}), [back, yen, dollars]);
      assert.deepStrictEqual(yield* moved({ search: "CHEQUE" }), [yen, dollars]);
      assert.deepStrictEqual(yield* moved({ customerId: kiku.id }), [yen]);
      assert.deepStrictEqual(yield* moved({ invoiceId: one }), [back, dollars]);
    }),
  );
});
