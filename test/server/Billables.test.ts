import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { BillableFilter, BillableInput, PlanInput } from "#domain/Billables";
import { CalendarDate } from "#domain/CalendarDate";
import type { BillableId, CustomerId } from "#domain/Ids";
import { CurrencyCode } from "#domain/Text";
import * as BillableList from "#server/BillableList";
import * as Billables from "#server/Billables";
import * as Billing from "#server/Billing";
import { Database } from "#server/database/Database";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Renewals from "#server/Renewals";
import * as Rewriting from "#server/Rewriting";

import { addAdmin, answerOf, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const on = (day: string) => CalendarDate.make(day);

const terms = Billables.usualTerms;

const note = (customerId: CustomerId, plan: PlanInput, values: Partial<BillableInput> = {}) =>
  World.onAccount(
    customerId,
    Billables.add({
      description: "Backup check",
      worth: { _tag: "Fixed", amount: Amount.Amount.make(500) },
      taxable: true,
      plan,
      note: "",
      ...values,
    }),
  );

const viewOf = (id: BillableId) => inquiry(BillableList.view(id));

const nowFor = (customerId: CustomerId, ...billables: ReadonlyArray<BillableId>) =>
  World.onAccount(customerId, Renewals.invoiceAhead({ services: [], domains: [], billables }));

const found = (filter: BillableFilter) =>
  Effect.map(inquiry(BillableList.list(filter)), ({ entries }) => Array.map(entries, Struct.get("id")));

/** What each unpaid invoice of a customer has on it. */
const owedBy = (customerId: CustomerId) =>
  Effect.map(
    World.unpaid(customerId),
    Array.map(({ items }) => Array.map(items, ({ amount, description }) => `${description} ${amount}`)),
  );

const queue = (item: BillableId) =>
  answerOf(operation(Billables.withOwnerOf(item)(Billables.plan(item, { _tag: "NextInvoice" }))));

const jpy = CurrencyCode.make("JPY");

const fixed = (amount: number) => ({ _tag: "Fixed", amount: Amount.Amount.make(amount) }) as const;

layer(World.layer, { buildPerTest: true })("Billable items", (test) => {
  test.effect("are invoiced several at once, with one invoice for each customer", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const lena = yield* World.addCustomer("Lena");
      const one = yield* note(ada.id, { _tag: "Held" }, { description: "Move" });
      const two = yield* note(ada.id, { _tag: "On", day: on("2025-03-01"), ...terms });
      const over = yield* note(lena.id, { _tag: "Held" }, { description: "Before" });
      yield* nowFor(lena.id, over);
      const three = yield* note(lena.id, { _tag: "NextInvoice" });
      assert.deepStrictEqual(yield* Renewals.invoiceBillables([one, two, three, over]), [
        { id: over, rule: "nothing_to_invoice" },
      ]);
      assert.deepStrictEqual(yield* owedBy(ada.id), [["Move 500", "Backup check 500"]]);
      assert.deepStrictEqual(yield* owedBy(lena.id), [["Before 500"], ["Backup check 500"]]);
    }),
  );

  test.effect("wait for the next invoice if staff say so, unless they recur or are over", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const held = yield* note(id, { _tag: "Held" });
      const monthly = yield* note(id, {
        _tag: "Every",
        day: on("2025-01-31"),
        every: 1,
        step: "month",
        left: null,
        ...terms,
      });
      const over = yield* note(id, { _tag: "Held" });
      yield* nowFor(id, over);
      assert.deepStrictEqual(yield* Effect.forEach([held, monthly, over], queue), [
        "done",
        "billable_recurs",
        "nothing_to_invoice",
      ]);
      assert.deepStrictEqual((yield* viewOf(held)).plan, { _tag: "NextInvoice" });
      World.isWith((yield* viewOf(monthly)).plan ?? undefined, { day: "2025-01-31" });
    }),
  );

  test.effect("are invoiced on their day, and again as often as planned", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const once = yield* note(id, { _tag: "On", day: on("2025-01-20"), ...terms }, { description: "Move" });
      const monthly = yield* note(id, {
        _tag: "Every",
        day: on("2025-01-31"),
        every: 1,
        step: "month",
        left: 3,
        ...terms,
      });
      const held = yield* note(id, { _tag: "Held" }, { description: "Later" });
      yield* World.liveThrough("2025-01-19");
      assert.deepStrictEqual(yield* owedBy(id), []);
      yield* World.liveThrough("2025-01-20");
      yield* World.liveThrough("2025-01-20");
      assert.deepStrictEqual(yield* owedBy(id), [["Move 500"]]);
      const [move] = yield* World.unpaid(id);
      World.isWith(move, { dueOn: "2025-02-03", owed: true });
      assert.strictEqual((yield* viewOf(once)).plan, null);

      // The daily work did not run for two months.
      yield* World.liveThrough("2025-03-01");
      assert.deepStrictEqual(yield* owedBy(id), [["Move 500"], ["Backup check 500", "Backup check 500"]]);
      World.isWith((yield* viewOf(monthly)).plan ?? undefined, { day: "2025-03-31", left: 1 });
      yield* World.liveThrough("2025-03-31");
      yield* World.liveThrough("2025-06-30");
      const { invoices, plan } = yield* viewOf(monthly);
      assert.strictEqual(plan, null);
      assert.lengthOf(invoices, 2);
      assert.deepStrictEqual((yield* viewOf(held)).plan, { _tag: "Held" });
    }),
  );

  test.effect("can go with the next renewal, and say what an hour costs", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* note(
        id,
        { _tag: "NextInvoice" },
        {
          description: "Help",
          worth: { _tag: "Hours", hours: 1.5, rate: Amount.Amount.make(8000) },
        },
      );
      yield* World.liveThrough("2025-01-31");
      assert.deepStrictEqual(yield* owedBy(id), []);
      yield* World.liveThrough("2025-02-01");
      const [lines] = yield* owedBy(id);
      assert.lengthOf(lines ?? [], 2);
      assert.strictEqual(lines?.[1], "Help (1.5 h at US$80.00) 12000");
    }),
  );

  test.effect("can be invoiced at once, also together with a renewal, and only by their customer", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const other = yield* World.addCustomer("Lena");
      const held = yield* note(id, { _tag: "Held" });
      const weekly = yield* note(id, {
        _tag: "Every",
        day: on("2025-02-01"),
        every: 1,
        step: "week",
        left: null,
        ...terms,
      });
      assert.strictEqual((yield* Effect.flip(nowFor(other.id, held)))._tag, "NotFound");
      yield* nowFor(id, held, weekly);
      assert.deepStrictEqual(yield* owedBy(id), [["Backup check 500", "Backup check 500"]]);
      World.isWith((yield* viewOf(weekly)).plan ?? undefined, { day: "2025-02-08" });
      const upcoming = yield* inquiry(ofAccount(id)(Renewals.upcoming));
      assert.deepStrictEqual(Array.map(upcoming.billables, Struct.get("id")), [weekly]);
      World.isWith(yield* Effect.flip(nowFor(id, held)), { rule: "nothing_to_invoice" });
    }),
  );

  test.effect("are not forgotten when they are taken off an invoice, and stay with one that replaces it", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const billable = yield* note(id, { _tag: "Held" });
      yield* nowFor(id, billable);
      const [first] = yield* World.unpaid(id);
      assert(first !== undefined);
      const [line] = first.items;
      assert(line !== undefined);
      yield* World.onAccount(
        id,
        Rewriting.replace(first.id, {
          due: first.dueOn,
          notes: "",
          reason: "",
          lines: [{ id: line.id, description: "Backup check in January", amount: line.amount, taxable: false }],
        }),
      );
      const { invoices, plan } = yield* viewOf(billable);
      assert.strictEqual(plan, null);
      assert.deepStrictEqual(Array.map(invoices, Struct.get("status")), ["unpaid", "cancelled"]);

      const [second] = yield* World.unpaid(id);
      assert(second !== undefined);
      yield* World.onAccount(id, Billing.cancel(second.id, { time: null, reason: "" }));
      assert.deepStrictEqual((yield* viewOf(billable)).plan, { _tag: "Held" });
    }),
  );

  test.effect("can be changed and looked for, and deleted until they were on an invoice", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const used = yield* note(id, { _tag: "On", day: on("2025-01-15"), ...terms });
      yield* World.liveThrough("2025-01-15");
      const unused = yield* note(id, { _tag: "NextInvoice" }, { description: "Cabling" });
      assert.deepStrictEqual(yield* found({ state: "planned" }), [unused]);
      assert.deepStrictEqual(yield* found({ state: "over" }), [used]);
      assert.deepStrictEqual(yield* found({ search: "cabl", customerId: id }), [unused]);
      assert.deepStrictEqual(yield* found({ state: "held" }), []);

      const edited = {
        description: "Cables",
        worth: { _tag: "Fixed", amount: Amount.Amount.make(700) },
        taxable: false,
        plan: { _tag: "Held" },
        note: "For the new office",
      } as const;
      yield* World.onAccount(id, Billables.edit(unused, edited));
      World.isWith(yield* viewOf(unused), edited);
      yield* World.onAccount(id, Billables.remove(unused));
      assert.strictEqual((yield* Effect.flip(viewOf(unused)))._tag, "NotFound");
      const refused = yield* answerOf(World.onAccount(id, Billables.remove(used)));
      assert.strictEqual(refused, "in_use");
    }),
  );

  test.effect("come in the order in which staff have to deal with them, and are counted in parts", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const other = yield* World.addCustomer("Lena", { currency: jpy });
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const admin = yield* addAdmin("Chief");
      const over = yield* note(id, { _tag: "Held" }, { description: "Move" });
      yield* nowFor(id, over);
      const next = yield* note(id, { _tag: "NextInvoice" }, { description: "Backup" });
      const late = yield* note(id, { _tag: "On", day: on("2025-03-01"), ...terms });
      const soon = yield* note(
        other.id,
        { _tag: "Every", day: on("2025-02-10"), every: 2, step: "week", left: null, ...terms },
        { worth: { _tag: "Hours", hours: 1.5, rate: Amount.Amount.make(8000) } },
      );
      const held = yield* note(id, { _tag: "Held" }).pipe(asAdmin(admin));

      assert.deepStrictEqual(yield* found({}), [held, soon, late, next, over]);
      assert.deepStrictEqual(yield* found({ state: "open" }), [held, soon, late, next]);
      assert.deepStrictEqual(yield* found({ state: "open", order: { by: "cost", isDescending: true } }), [
        soon,
        held,
        late,
        next,
      ]);
      assert.deepStrictEqual(yield* found({ invoicing: "Every" }), [soon]);
      assert.deepStrictEqual(yield* found({ recorder: admin }), [held]);
      assert.deepStrictEqual(yield* found({ recorder: "system", state: "held" }), []);
      assert.deepStrictEqual(yield* found({ search: "len" }), [soon]);
      assert.deepStrictEqual(yield* found({ currency: CurrencyCode.make("USD"), state: "planned" }), [late, next]);

      // What goes with the next invoice is told its day, which is the one of the renewal.
      const days = yield* Effect.map(inquiry(BillableList.list({})), ({ entries }) =>
        Array.map(entries, ({ admin: by, nextOn }) => [by, nextOn]),
      );
      assert.deepStrictEqual(days, [
        ["Chief", null],
        [null, "2025-02-10"],
        [null, "2025-03-01"],
        [null, "2025-02-01"],
        [null, null],
      ]);

      const sums = yield* inquiry(BillableList.sums({ state: "open" }));
      assert.deepStrictEqual(sums.counts, { all: 5, open: 4, held: 1, planned: 3, over: 1 });
      assert.deepStrictEqual(
        Array.map(sums.costs, ({ amount, currency }) => `${currency.code} ${amount}`),
        ["JPY 12000", "USD 1500"],
      );
      assert.deepStrictEqual(sums.recorders, [{ id: admin, name: "Chief" }]);
    }),
  );

  test.effect("are due when staff say, and only mailed if they want", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* note(id, { _tag: "On", day: on("2025-01-20"), daysToPay: 30, notify: false });
      yield* World.liveThrough("2025-01-20");
      const [quiet] = yield* World.unpaid(id);
      World.isWith(quiet, { dueOn: "2025-02-19", owed: true });
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), 0);

      // What is on one invoice has one day, and is mailed if anything of it is to be.
      yield* note(id, { _tag: "On", day: on("2025-01-25"), daysToPay: 30, notify: false });
      yield* note(id, { _tag: "On", day: on("2025-01-25"), daysToPay: 7, notify: true });
      yield* World.liveThrough("2025-01-25");
      const [, both] = yield* World.unpaid(id);
      World.isWith(both, { dueOn: "2025-02-01" });
      assert.lengthOf(both?.items ?? [], 2);
      assert.strictEqual(yield* World.mailsOf("InvoiceCreated"), 1);
    }),
  );

  test.effect("are stopped without a change to the invoices they were on, and tell what comes", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const monthly = yield* note(id, {
        _tag: "Every",
        day: on("2025-01-31"),
        every: 1,
        step: "month",
        left: null,
        ...terms,
      });
      yield* World.liveThrough("2025-01-31");
      const running = yield* viewOf(monthly);
      assert.deepStrictEqual(running.ahead, [on("2025-02-28"), on("2025-03-31"), on("2025-04-30")]);
      assert.deepStrictEqual(
        Array.map(running.invoices, ({ amount, issuedOn }) => [issuedOn, amount.amount]),
        [["2025-01-31", 500]],
      );
      yield* World.onAccount(id, Billables.stop(monthly));
      const stopped = yield* viewOf(monthly);
      assert.strictEqual(stopped.plan, null);
      assert.deepStrictEqual(stopped.ahead, []);
      assert.lengthOf(stopped.invoices, 1);
      yield* World.liveThrough("2025-03-31");
      assert.lengthOf(yield* owedBy(id), 1);
    }),
  );

  test.effect("say in their history what became of them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const billable = yield* note(id, { _tag: "Held" });
      const same = { description: "Backup check", taxable: true, plan: { _tag: "Held" }, note: "" } as const;
      yield* World.onAccount(id, Billables.edit(billable, { ...same, worth: fixed(700) }));
      yield* World.onAccount(id, Billables.edit(billable, { ...same, worth: fixed(700), taxable: false }));
      yield* World.onAccount(id, Billables.stop(billable));
      yield* World.onAccount(id, Billables.stop(billable));
      yield* World.onAccount(id, Billables.remove(billable));
      const { read } = yield* Database;
      const entries = yield* read.query.activities.findMany({
        where: { customerId: id },
        columns: { activity: true, names: true },
        orderBy: { id: "asc" },
      });
      const about = Array.filter(entries, ({ names }) => Array.contains(names, billable));
      assert.deepStrictEqual(
        Array.map(about, ({ activity }) => activity._tag),
        ["BillableAdded", "BillableEdited", "BillableEdited", "BillableStopped", "BillableDeleted"],
      );
      // Only a change of what it costs is worth a word of its own.
      assert.deepStrictEqual(
        Array.flatMap(about, ({ activity }) =>
          activity._tag === "BillableEdited" ? [activity.cost?.after.amount] : [],
        ),
        [Amount.Amount.make(700), undefined],
      );
    }),
  );
});
