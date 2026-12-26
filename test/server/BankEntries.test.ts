/** Money that a bank tells of comes into the books once, for whom it is from and what it is for. */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Layer, Redacted, Schema, Struct } from "effect";
import { HttpEffect } from "effect/http";

import * as Amount from "#domain/Amount";
import { type BankEntryView, type BankMatch, type BankTarget, StatementLayout } from "#domain/BankEntries";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import * as BankEntries from "#server/BankEntries";
import * as Billing from "#server/Billing";
import { foreseen } from "#server/Consequences";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import * as Invoices from "#server/Invoices";
import { inquiry, ofAccount, operation, withAccount } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Staff from "#server/Staff";
import * as Transactions from "#server/Transactions";

import { byHand, type Line, statement } from "../support/bank.ts";
import { addAdmin, answerOf, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const byItself = { ...byHand, isAutomatic: true };

/** Has the same administrator do everything. */
const asStaff = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const found = yield* read.query.admins.findFirst({ columns: { id: true } });
    return yield* asAdmin(found?.id ?? (yield* addAdmin("Grace")))(effect);
  });

const look = (lines: ReadonlyArray<Line>) => inquiry(BankEntries.look(statement(lines)));

const enter = (lines: ReadonlyArray<Line>, reading = byHand) => asStaff(BankEntries.enter(statement(lines), reading));

const table = (...rows: ReadonlyArray<string>) =>
  new TextEncoder().encode(Array.join(["Day;Who;What for;Sum;Kind", ...rows], "\n"));

const invoiceFor = (customerId: CustomerId, amount: number, draft = false) =>
  Effect.gen(function* () {
    const { id } = yield* World.onAccount(
      customerId,
      Invoices.raise({
        lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(amount), taxable: false }],
        due: World.begin,
        draft,
      }),
    );
    const { number } = yield* World.invoiceNow(id);
    return { id, number: number ?? "" };
  });

const all = Effect.map(inquiry(BankEntries.list({})), Struct.get("entries"));

/** The money that somebody has sent. */
const from = Effect.fnUntraced(function* (name: string) {
  return yield* Effect.fromOption(Array.findFirst(yield* all, ({ party }) => party === name));
});

const share = (id: InvoiceId, amount: number) => ({ id, amount: Amount.Positive.make(amount) });

const match = (customerId: CustomerId, entries: ReadonlyArray<BankEntryView>, values: Partial<BankMatch> = {}) =>
  operation(
    withAccount(customerId)(
      BankEntries.match({
        entries: Array.map(entries, Struct.get("id")),
        invoices: [],
        waives: false,
        remembers: false,
        ...values,
      }),
    ),
  ).pipe(asStaff);

const setAside = (entries: ReadonlyArray<BankEntryView>, isIgnored: boolean) =>
  asStaff(operation(BankEntries.setAside({ entries: Array.map(entries, Struct.get("id")), isIgnored })));

const states = Effect.map(all, (entries) => Array.map(entries, ({ party, state }) => [party, state] as const));

layer(World.layer, { buildPerTest: true })("A statement", (test) => {
  test.effect("is read once, however often the bank tells of the same money", () =>
    Effect.gen(function* () {
      const first: ReadonlyArray<Line> = [
        { name: "Ada", amount: "10.00", text: "Thank you", reference: "B-1" },
        // Twice the same on one day is money twice.
        { name: "Ada", amount: "5.00", text: "Again", on: "2025-01-13" },
        { name: "Ada", amount: "5.00", text: "Again", on: "2025-01-13" },
        { name: "The landlord", amount: "-900.00", text: "Rent" },
        { name: "Nobody", amount: "0.005" },
      ];
      const { accounts, format } = yield* look(first);
      assert.strictEqual(format, "CAMT.053");
      assert.deepStrictEqual(accounts, [
        {
          number: "DE02120300000000202051",
          name: "Business account",
          currency: World.usd,
          from: CalendarDate.make("2025-01-13"),
          until: CalendarDate.make("2025-01-14"),
          fresh: 3,
          known: 0,
          outgoing: 1,
          unreadable: 1,
          former: null,
        },
      ]);
      assert.deepStrictEqual(yield* all, []);
      assert.deepStrictEqual(yield* enter(first, byItself), { entered: 3, matched: 0 });

      const next: ReadonlyArray<Line> = [...first, { name: "Ada", amount: "5.00", text: "Again", on: "2025-01-13" }];
      World.isWith((yield* look(next)).accounts[0], {
        fresh: 1,
        known: 3,
        former: { gateway: "Bank", isAutomatic: true },
      });
      assert.deepStrictEqual(yield* enter(next), { entered: 1, matched: 0 });
      assert.deepStrictEqual(yield* enter(next), { entered: 0, matched: 0 });

      // What went away is nobody's business here.
      const kept = yield* all;
      assert.deepStrictEqual(
        Array.map(kept, ({ amount, bookedOn }) => [bookedOn, amount.amount]),
        [
          ["2025-01-13", 500],
          ["2025-01-14", 1000],
          ["2025-01-13", 500],
          ["2025-01-13", 500],
        ],
      );
      assert.deepStrictEqual(yield* inquiry(BankEntries.counts), { open: 4, matched: 0, ignored: 0 });
      World.isWith((yield* inquiry(BankEntries.accounts))[0], { name: "Business account", currency: "USD" });
    }),
  );

  test.effect("in a currency that the operator does not have is refused, and so is what is none", () =>
    Effect.gen(function* () {
      const other = statement([{ name: "Ada", amount: "10.00" }], "CHF");
      assert.strictEqual(yield* answerOf(inquiry(BankEntries.look(other))), "statement_currency_unknown");
      assert.strictEqual(
        yield* answerOf(asStaff(BankEntries.enter(new TextEncoder().encode("Day;Amount"), byHand))),
        "statement_unreadable",
      );
    }),
  );

  test.effect("comes from a table too, which has to be explained only once", () =>
    Effect.gen(function* () {
      const first = table("13.01.2025;Ada;INV-1;10,00;1", "14.01.2025;Rent;;-5,00;2");
      const { accounts, format, table: proposed } = yield* inquiry(BankEntries.look(first));
      assert.strictEqual(format, "CSV");
      // Nothing in it says which account it is about.
      assert.deepStrictEqual(accounts, []);
      assert.strictEqual(proposed?.isKnown, false);
      assert.deepStrictEqual(proposed?.columns[1], { name: "Who", example: "Ada" });
      const layout = yield* Schema.decodeUnknownEffect(StatementLayout)({
        ...proposed?.layout,
        columns: ["bookedOn", "party", "text", "amount", null],
        account: "117-1",
      });
      assert.strictEqual(layout.currency, "USD");
      const [account] = (yield* inquiry(BankEntries.look(first, layout))).accounts;
      World.isWith(account, { number: "117-1", currency: "USD", fresh: 1, outgoing: 1, unreadable: 0, former: null });

      assert.strictEqual(yield* answerOf(asStaff(BankEntries.enter(first, byHand))), "statement_unreadable");
      assert.deepStrictEqual(yield* asStaff(BankEntries.enter(first, { ...byHand, layout })), {
        entered: 1,
        matched: 0,
      });
      World.isWith(yield* from("Ada"), { text: "INV-1", bookedOn: "2025-01-13" });

      const second = yield* inquiry(
        BankEntries.look(table("13.01.2025;Ada;INV-1;10,00;1", "15.01.2025;Charles;INV-2;7,00;1")),
      );
      World.isWith(second.table ?? undefined, { layout, isKnown: true });
      World.isWith(second.accounts[0], { fresh: 1, known: 1, former: { gateway: "Bank", isAutomatic: false } });
      const other = yield* inquiry(BankEntries.look(new TextEncoder().encode("Day;Who;Sum\n13.01.2025;Ada;10,00")));
      assert.deepStrictEqual(other.accounts, []);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Money at a bank", (test) => {
  test.effect("pays by itself what its text names if payer and amount agree, and waits for staff otherwise", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: charles } = yield* World.addCustomer("Charles Babbage");
      const one = yield* invoiceFor(ada, 1000);
      const two = yield* invoiceFor(ada, 2500);
      const three = yield* invoiceFor(ada, 700);
      const his = yield* invoiceFor(charles, 400);
      const outcome = yield* enter(
        [
          { name: "LOVELACE ADA", amount: "35.00", text: `${one.number} and ${two.number}`, reference: "B-1" },
          { name: "Lovelace Ltd", amount: "7.00", text: three.number },
          { name: "Charles Babbage", amount: "3.99", text: his.number },
          { name: "Ada Lovelace", amount: "7.00", text: "For the work" },
          { name: "Charles Babbage", amount: "11.00", text: `${his.number} ${three.number}` },
        ],
        byItself,
      );
      assert.deepStrictEqual(outcome, { entered: 5, matched: 1 });
      const { payment, state } = yield* from("LOVELACE ADA");
      assert.strictEqual(state, "matched");
      assert(payment !== null);
      assert.strictEqual(payment.customer.name, "Ada Lovelace");
      assert.sameMembers(Array.map(payment.invoices, Struct.get("number")), [one.number, two.number]);
      World.isWith(yield* World.invoiceNow(two.id), { status: "paid", paidOn: "2025-01-14" });
      World.isWith(yield* World.invoiceNow(three.id), { status: "unpaid" });
      assert.deepStrictEqual(yield* inquiry(BankEntries.counts), { open: 4, matched: 1, ignored: 0 });
      const { entries: matched } = yield* inquiry(BankEntries.list({ state: "matched" }));
      assert.strictEqual(matched.length, 1);
      const { entries: found } = yield* inquiry(BankEntries.list({ state: "open", search: "11.00" }));
      assert.deepStrictEqual(Array.map(found, Struct.get("party")), ["Charles Babbage"]);
    }),
  );

  test.effect("is matched by staff, whose word for who paid holds from then on", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const one = yield* invoiceFor(ada, 1000);
      const two = yield* invoiceFor(ada, 2000);
      const account = "DE89370400440532013000";
      yield* enter([
        { name: "Byron Estate", account, amount: "8.00" },
        { name: "Byron Estate", account, amount: "24.50" },
      ]);
      // Both together pay the first invoice, then the second one, and the rest is credit.
      yield* match(ada, yield* all, {
        invoices: [share(one.id, 1000), share(two.id, 2000)],
        remembers: true,
      });
      World.isWith(yield* World.invoiceNow(one.id), { status: "paid" });
      World.isWith(yield* World.invoiceNow(two.id), { status: "paid" });
      assert.strictEqual(yield* World.creditOf(ada), 250);

      const three = yield* invoiceFor(ada, 5000);
      const { payable } = yield* World.invoiceNow(three.id);
      const next = (day: string): Line => ({ name: "Estate", account, amount: "47.50", text: three.number, on: day });
      assert.strictEqual(payable, 5000);
      assert.deepStrictEqual(yield* enter([next("2025-01-15")], byItself), { entered: 1, matched: 1 });
      World.isWith(yield* World.invoiceNow(three.id), { status: "paid", credit: 250 });

      // Whoever takes the word back is asked again.
      const four = yield* invoiceFor(ada, 100);
      yield* enter([{ name: "Estate", account, amount: "1.00", text: four.number }]);
      const [last] = yield* all;
      assert(last !== undefined);
      yield* match(ada, [last], { invoices: [share(four.id, 100)] });
      const five = yield* invoiceFor(ada, 200);
      const again = { name: "Estate", account, amount: "2.00", text: five.number };
      assert.deepStrictEqual(yield* enter([again], byItself), { entered: 1, matched: 0 });
    }),
  );

  test.effect("is told on the page of its payment, with the account where it arrived", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const one = yield* invoiceFor(ada, 1000);
      yield* enter([{ name: "Byron Estate", amount: "10.00", on: "2025-01-13" }]);
      yield* match(ada, yield* all, { invoices: [share(one.id, 1000)] });
      const { entries } = yield* inquiry(Transactions.list({ customerId: ada }));
      const [payment] = entries;
      assert(payment !== undefined);
      const { arrival, invoices } = yield* inquiry(Transactions.view(payment.id));
      assert.strictEqual(arrival?.account.name, "Business account");
      World.isWith(arrival ?? undefined, { bookedOn: "2025-01-13", amount: World.dollars(1000) });
      assert.deepStrictEqual(Array.map(invoices, Struct.pick(["id", "contents"])), [
        { id: one.id, contents: [{ _tag: "Other", description: "Work" }] },
      ]);
    }),
  );

  test.effect("that is too little leaves the rest unpaid, or a credit note takes it back", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const one = yield* invoiceFor(ada, 1000);
      const two = yield* invoiceFor(ada, 1000);
      yield* enter([
        { name: "One", amount: "9.90" },
        { name: "Two", amount: "9.90" },
      ]);
      yield* match(ada, [yield* from("One")], { invoices: [share(one.id, 990)] });
      World.isWith(yield* World.invoiceNow(one.id), { status: "unpaid", payable: 1000, paid: 990 });

      const input = { invoices: [share(two.id, 990)], waives: true };
      const entry = yield* from("Two");
      const effects = yield* foreseen(
        [ada],
        withAccount(ada)(BankEntries.match({ entries: [entry.id], remembers: false, ...input })),
      ).pipe(asStaff);
      assert.isTrue(Array.isReadonlyArrayNonEmpty(effects));
      World.isWith(yield* World.invoiceNow(two.id), { status: "unpaid", paid: 0 });
      yield* match(ada, [entry], input);
      World.isWith(yield* World.invoiceNow(two.id), { status: "paid", payable: 990, paid: 990 });
      const { corrections } = yield* inquiry(ofAccount(ada)(Billing.view(two.id)));
      assert.deepStrictEqual(
        Array.map(corrections, ({ kind, reason }) => [kind, reason] as const),
        [["credit_note", "Rest waived"]],
      );
    }),
  );

  test.effect("issues the draft that it is for, and never pays more than there is of either", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: charles } = yield* World.addCustomer("Charles Babbage");
      const draft = yield* invoiceFor(ada, 1000, true);
      const his = yield* invoiceFor(charles, 1000);
      yield* enter([{ name: "Ada", amount: "15.00" }]);
      const entry = yield* from("Ada");
      const paying = (invoices: BankMatch["invoices"]) => answerOf(match(ada, [entry], { invoices }));
      assert.strictEqual(yield* paying([share(his.id, 1000)]), "NotFound");
      const second = yield* invoiceFor(ada, 1000);
      assert.strictEqual(yield* paying([share(second.id, 1001)]), "amount_exceeds_balance");
      assert.strictEqual(yield* paying([share(second.id, 1000), share(draft.id, 1000)]), "shares_exceed_money");
      World.isWith(yield* World.invoiceNow(draft.id), { status: "draft", number: null });

      assert.strictEqual(yield* paying([share(draft.id, 1000), share(second.id, 500)]), "done");
      World.isWith(yield* World.invoiceNow(draft.id), { status: "paid", paidOn: "2025-01-14" });
      World.isWith(yield* World.invoiceNow(second.id), { status: "unpaid", paid: 500 });
      assert.strictEqual(yield* paying([]), "bank_entry_settled");
    }),
  );

  test.effect("is there to be matched again once its payment was taken out of the books", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: charles } = yield* World.addCustomer("Charles Babbage");
      yield* enter([{ name: "C. Babbage", amount: "15.00", reference: "B-1" }]);
      const wrong = yield* from("C. Babbage");
      yield* match(ada, [wrong]);
      assert.strictEqual(yield* World.creditOf(ada), 1500);
      assert.strictEqual(yield* answerOf(setAside([wrong], true)), "bank_entry_settled");

      const { payment } = yield* from("C. Babbage");
      assert(payment !== null);
      yield* asStaff(Payments.strike(payment.id));
      World.isWith(yield* from("C. Babbage"), { state: "open", payment: null });
      yield* match(charles, [wrong]);
      assert.deepStrictEqual([yield* World.creditOf(ada), yield* World.creditOf(charles)], [0, 1500]);
      assert.deepStrictEqual(yield* inquiry(BankEntries.counts), { open: 0, matched: 1, ignored: 0 });
    }),
  );

  test.effect("that is from no customer is put aside, until somebody knows better", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      yield* enter([{ name: "The tax office", amount: "15.00" }]);
      const entry = yield* from("The tax office");
      yield* setAside([entry], true);
      assert.deepStrictEqual(yield* states, [["The tax office", "ignored"]]);
      assert.strictEqual(yield* answerOf(match(ada, [entry])), "bank_entry_settled");
      yield* setAside([entry], false);
      yield* match(ada, [entry]);
      assert.deepStrictEqual(yield* states, [["The tax office", "matched"]]);
    }),
  );

  test.effect("is booked though the bank gives it a name twice, but not beside the same payment by hand", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      yield* enter([
        { name: "One", amount: "1.00", reference: "0000" },
        { name: "Two", amount: "2.00", reference: "0000" },
        { name: "Three", amount: "3.00", reference: "B-3" },
      ]);
      yield* match(ada, [yield* from("One")]);
      yield* match(ada, [yield* from("Two")]);
      assert.strictEqual(yield* World.creditOf(ada), 300);

      const note = { paidOn: World.begin, gateway: "Bank", reference: "B-3", fee: Amount.zero, note: "" };
      yield* World.onAccount(
        ada,
        Transactions.receive({
          ...note,
          amount: Amount.Positive.make(300),
          invoices: [],
          asCredit: true,
          notify: false,
        }),
      ).pipe(asStaff);
      assert.strictEqual(yield* answerOf(match(ada, [yield* from("Three")])), "transactions_reference_taken");
    }),
  );
});

const told = (targets: ReadonlyArray<BankTarget>) =>
  Array.map(targets, (target) =>
    target._tag === "Credit" ? target.customer.name : ([target.number, target.isNamed] as const),
  );

layer(World.layer, { buildPerTest: true })("What money can be for", (test) => {
  test.effect("begins with what it names, then what whoever paid owes, then what is due first", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: charles } = yield* World.addCustomer("Charles Babbage");
      const his = yield* invoiceFor(charles, 400);
      const hers = yield* invoiceFor(ada, 1000);
      const named = yield* invoiceFor(ada, 2500);
      const draft = yield* invoiceFor(ada, 700, true);
      yield* enter([{ name: "Estate", amount: "1.00" }]);
      yield* match(ada, yield* all, { remembers: true });
      yield* enter([{ name: "Estate", amount: "20.00", text: named.number }]);
      const [entry] = yield* all;
      assert(entry !== undefined);
      const targets = (search?: string) =>
        Effect.map(
          inquiry(BankEntries.targets({ entryId: entry.id, ...(search === undefined ? {} : { search }) })),
          told,
        );
      assert.deepStrictEqual(yield* targets(), [
        [named.number, true],
        [hers.number, false],
        [his.number, false],
      ]);
      assert.deepStrictEqual(yield* targets("Lovelace"), [
        [named.number, true],
        [hers.number, false],
        "Ada Lovelace",
        [null, false],
      ]);
      assert.deepStrictEqual(yield* targets("4.00"), [[his.number, false]]);
      assert.deepStrictEqual(yield* targets(hers.number), [[hers.number, false]]);
      assert.strictEqual(draft.number, "");
      assert.deepStrictEqual(told(yield* inquiry(BankEntries.targets({ search: "nothing" }))), []);
    }),
  );
});

const change = (values: Partial<typeof tables.bankEntries.$inferInsert>) =>
  Effect.exit(operation(Writer.use((writer) => writer.update(tables.bankEntries).set(values))));

layer(World.layer, { buildPerTest: true })("The database", (test) => {
  test.effect("has no money that is ignored and booked at once, or that went away", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      yield* enter([{ name: "Ada", amount: "10.00" }]);
      yield* match(ada, yield* all);
      assert.isTrue(Exit.isFailure(yield* change({ isIgnored: true })));
      assert.isTrue(Exit.isFailure(yield* change({ amount: Amount.Amount.make(-1000) })));
      assert.isTrue(Exit.isSuccess(yield* change({ isIgnored: false })));
    }),
  );
});

const served = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(World.layer));

layer(served, { buildPerTest: true })("The bank over HTTP", (test) => {
  test.effect("takes the file of whoever may change invoices, and shows what came of it to all who may see them", () =>
    Effect.gen(function* () {
      const { id: ada } = yield* World.addCustomer("Ada Lovelace");
      const { id: invoiceId, number } = yield* invoiceFor(ada, 1000);
      const { answer } = yield* Backend;
      const handle = HttpEffect.toWebHandler(answer);
      const context = yield* Effect.context();
      const admin = yield* addAdmin("Grace");
      const ask = Effect.fnUntraced(function* (permission: Permission, path: string, body?: FormData) {
        const { key } = yield* operation(
          Staff.addKey(admin, { description: "Bank", permissions: [permission], networks: [], days: null }),
        );
        const request = new Request(`http://localhost/api/staff/${path}`, {
          headers: { authorization: `Bearer ${Redacted.value(key)}` },
          ...(body === undefined ? {} : { method: "POST", body }),
        });
        return yield* Effect.promise(() => handle(request, context));
      });
      const form = () => {
        const body = new FormData();
        const lines = [{ name: "Ada Lovelace", amount: "10.00", text: number }];
        body.set("file", new File([statement(lines)], "statement.xml", { type: "application/xml" }));
        return body;
      };
      const whole = form();
      whole.set("input", '{ "gateway": "banktransfer", "isAutomatic": true }');

      assert.strictEqual((yield* ask("billing", "bank-statements/content", form())).status, 403);
      const content = yield* ask("billing.change", "bank-statements/content", form());
      assert.include(yield* Effect.promise(() => content.text()), '"fresh":1');
      const entered = yield* ask("billing.change", "bank-statements", whole);
      assert.deepStrictEqual(yield* Effect.promise(() => entered.json()), { entered: 1, matched: 1 });
      World.isWith(yield* World.invoiceNow(invoiceId), { status: "paid" });
      const counted = yield* ask("billing", "bank-entries/counts");
      assert.deepStrictEqual(yield* Effect.promise(() => counted.json()), { open: 0, matched: 1, ignored: 0 });
    }),
  );
});
