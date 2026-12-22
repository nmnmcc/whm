import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { BillableFilter, BillableInput, PlanInput } from "#domain/Billables";
import { CalendarDate } from "#domain/CalendarDate";
import type { BillableId, CustomerId } from "#domain/Ids";
import * as Billables from "#server/Billables";
import * as Billing from "#server/Billing";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Renewals from "#server/Renewals";
import * as Rewriting from "#server/Rewriting";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

const on = (day: string) => CalendarDate.make(day);

const note = (customerId: CustomerId, plan: PlanInput, values: Partial<BillableInput> = {}) =>
  World.onAccount(
    customerId,
    Billables.add({
      description: "Backup check",
      worth: { _tag: "Fixed", amount: Amount.Amount.make(500) },
      taxable: true,
      plan,
      ...values,
    }),
  );

const viewOf = (id: BillableId) => inquiry(Billables.view(id));

const nowFor = (customerId: CustomerId, ...billables: ReadonlyArray<BillableId>) =>
  World.onAccount(customerId, Renewals.invoiceAhead({ services: [], domains: [], billables }));

const found = (filter: BillableFilter) =>
  Effect.map(inquiry(Billables.list(filter)), ({ entries }) => Array.map(entries, Struct.get("id")));

/** What each unpaid invoice of a customer has on it. */
const owedBy = (customerId: CustomerId) =>
  Effect.map(
    World.unpaid(customerId),
    Array.map(({ items }) => Array.map(items, ({ amount, description }) => `${description} ${amount}`)),
  );

const queue = (item: BillableId) => answerOf(operation(Billables.withOwnerOf(item)(Billables.queue(item))));

layer(World.layer, { buildPerTest: true })("Billable items", (test) => {
  test.effect("are invoiced several at once, with one invoice for each customer", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const lena = yield* World.addCustomer("Lena");
      const one = yield* note(ada.id, { _tag: "Held" }, { description: "Move" });
      const two = yield* note(ada.id, { _tag: "On", day: on("2025-03-01") });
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
      const monthly = yield* note(id, { _tag: "Every", day: on("2025-01-31"), every: 1, step: "month", left: null });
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
      const once = yield* note(id, { _tag: "On", day: on("2025-01-20") }, { description: "Move" });
      const monthly = yield* note(id, { _tag: "Every", day: on("2025-01-31"), every: 1, step: "month", left: 3 });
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
      const weekly = yield* note(id, { _tag: "Every", day: on("2025-02-01"), every: 1, step: "week", left: null });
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
      const used = yield* note(id, { _tag: "On", day: on("2025-01-15") });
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
      } as const;
      yield* World.onAccount(id, Billables.edit(unused, edited));
      World.isWith(yield* viewOf(unused), edited);
      yield* World.onAccount(id, Billables.remove(unused));
      assert.strictEqual((yield* Effect.flip(viewOf(unused)))._tag, "NotFound");
      const refused = yield* answerOf(World.onAccount(id, Billables.remove(used)));
      assert.strictEqual(refused, "in_use");
    }),
  );
});
