import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import { TicketNumber } from "#domain/Support";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { first, inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Totals from "#server/Totals";
import * as Transactions from "#server/Transactions";

import * as World from "../support/world.ts";

const positive = (value: number) => Amount.Positive.make(value);

const raised = (id: CustomerId, amount: number, due: string, draft = false) =>
  World.onAccount(
    id,
    Invoices.raise({
      lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(amount), taxable: false }],
      due: CalendarDate.make(due),
      draft,
    }),
  );

const received = (id: CustomerId, amount: number, invoices: ReadonlyArray<InvoiceId>, reference: string) =>
  World.onAccount(
    id,
    Transactions.receive({
      amount: positive(amount),
      asCredit: true,
      invoices,
      reference,
      paidOn: World.begin,
      gateway: "Bank",
      fee: Amount.Amount.make(30),
      note: "",
    }),
  );

const paymentOf = (id: CustomerId, reference: string) =>
  Effect.flatMap(Database, ({ read }) =>
    known(read.query.transactions.findFirst({ where: { customerId: id, reference } })),
  );

layer(World.layer, { buildPerTest: true })("The totals of an account", (test) => {
  test.effect("count invoices by standing, the money that stays, and what is still going", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada Lovelace", {
        createdAt: DateTime.makeUnsafe("2023-10-01T12:00:00Z"),
      });
      yield* raised(id, 1000, World.begin);
      // Raised when its day was still to come.
      yield* World.setDay(CalendarDate.make("2025-01-01"));
      yield* raised(id, 2000, "2025-01-01");
      yield* World.setDay(World.begin);
      yield* raised(id, 700, World.begin, true);
      const paid = yield* raised(id, 500, World.begin);
      yield* received(id, 500, [paid.id], "paid");
      yield* World.onAccount(
        id,
        Payments.refund((yield* paymentOf(id, "paid")).id, {
          amount: positive(200),
          way: { _tag: "External", reference: "back" },
          reason: "Goodwill",
          notify: false,
        }),
      );
      // A payment that was noted by mistake and struck again is in no sum.
      yield* received(id, 300, [], "wrong");
      yield* World.onAccount(id, Payments.strike((yield* paymentOf(id, "wrong")).id));
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          const department = yield* known(
            first(
              writer
                .insert(tables.departments)
                .values({ name: { en: "Help" } })
                .returning(),
            ),
          );
          const opened = DateTime.makeUnsafe("2025-01-10T00:00:00Z");
          const ticket = {
            departmentId: department.id,
            customerId: id,
            copies: [],
            language: "en" as const,
            subject: "Help",
            source: "web" as const,
            lastReplyAt: opened,
            createdAt: opened,
          };
          yield* writer.insert(tables.tickets).values([
            { ...ticket, number: TicketNumber.make("ABCD2345") },
            { ...ticket, number: TicketNumber.make("ABCD2346"), status: "closed" },
          ]);
        }),
      );

      const totals = yield* inquiry(ofAccount(id)(Totals.ofCustomer));
      assert.deepStrictEqual(
        Array.map(totals.invoices, ({ count, standing, sum }) => [standing, count, sum.amount]),
        [
          ["paid", 1, 500],
          ["open", 1, 1000],
          ["overdue", 1, 2000],
          ["draft", 1, 700],
          ["cancelled", 0, 0],
          ["refunded", 0, 0],
        ],
      );
      assert.deepStrictEqual(
        [totals.received.amount, totals.refunded.amount, totals.fees.amount, totals.net.amount],
        [500, 200, 30, 270],
      );
      assert.deepStrictEqual(totals.tickets, { going: 1, all: 2 });
      assert.deepStrictEqual(totals.services, { going: 0, all: 0 });
      assert.strictEqual(totals.months, 15);
    }),
  );

  test.effect("keep as fees what a payment provider kept of a payment that it took back, and for taking it back", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const invoice = yield* raised(id, 1000, World.begin);
      yield* World.onAccount(
        id,
        Effect.flatMap(Ledger.invoiceOf(invoice.id), (now) =>
          Ledger.receive(now, {
            gateway: "stripe",
            reference: "pi_1",
            amount: Amount.Amount.make(1000),
            fee: Amount.Amount.make(59),
          }),
        ),
      );
      yield* World.tell({
        _tag: "Disputed",
        payment: "pi_1",
        reference: "du_1",
        amount: World.dollars(1000),
        reason: "fraudulent",
        state: "lost",
        dueBy: null,
        fee: World.dollars(1500),
        takesBack: true,
      });

      const totals = yield* inquiry(ofAccount(id)(Totals.ofCustomer));
      assert.deepStrictEqual(
        [totals.received.amount, totals.refunded.amount, totals.fees.amount, totals.net.amount],
        [0, 0, 1559, -1559],
      );
      assert.deepInclude(totals.invoices, { standing: "open", count: 1, sum: World.dollars(1000) });
    }),
  );
});
