import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Order, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { AdminId, CustomerId, InvoiceId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import type { Overview } from "#domain/Reports";
import { TicketNumber } from "#domain/Support";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import * as Ledger from "#server/Ledger";
import { first, inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Reports from "#server/Reports";
import * as Totals from "#server/Totals";
import * as Transactions from "#server/Transactions";

import { addAdmin, addColleague, addDepartment, asAdmin, open } from "../support/desk.ts";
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
      notify: false,
      invoices: World.sharing(invoices),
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

      const { money, ...totals } = yield* inquiry(ofAccount(id)(Totals.ofCustomer));
      assert.deepStrictEqual(
        Array.map(money?.invoices ?? [], ({ count, standing, sum }) => [standing, count, sum.amount]),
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
        [money?.received.amount, money?.refunded.amount, money?.fees.amount, money?.net.amount],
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

      const { money } = yield* inquiry(ofAccount(id)(Totals.ofCustomer));
      assert.deepStrictEqual(
        [money?.received.amount, money?.refunded.amount, money?.fees.amount, money?.net.amount],
        [0, 0, 1559, -1559],
      );
      assert.deepInclude(money?.invoices ?? [], { standing: "open", count: 1, sum: World.dollars(1000) });
    }),
  );

  test.effect("say to each of the staff only what is of the areas that they may see", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      yield* open(id, desk);
      yield* addAdmin("Root");
      const shown = (admin: AdminId) =>
        Effect.map(inquiry(ofAccount(id)(Totals.ofCustomer)).pipe(asAdmin(admin)), Struct.omit(["months"]));
      assert.deepStrictEqual(yield* shown(yield* addColleague("Clerk", ["customers"])), {});
      const books = yield* shown(yield* addColleague("Books", ["customers", "billing"]));
      assert.deepStrictEqual(Struct.keys(books), ["money"]);
      const operator = yield* shown(yield* addColleague("Operator", ["customers", "services"]));
      assert.deepStrictEqual(Array.sort(Struct.keys(operator), Order.String), ["domains", "services"]);
      const help = yield* addColleague("Help", ["customers", "support"], [desk]);
      assert.deepStrictEqual(yield* shown(help), { tickets: { going: 1, all: 1 } });
      const elsewhere = yield* addColleague("Sales", ["customers", "support"], [yield* addDepartment("Sales")]);
      assert.deepStrictEqual(yield* shown(elsewhere), { tickets: { going: 0, all: 0 } });
    }),
  );

  test.effect("are in the overview of the whole business only for whoever may see their area, too", () =>
    Effect.gen(function* () {
      yield* addAdmin("Root");
      const areas = {
        orders: ["pendingOrders"],
        billing: ["overdueInvoices"],
        services: ["activeDomains", "activeServices", "cancelRequests", "domainFindings", "pendingServices"],
        customers: ["activeCustomers"],
        logs: ["daily", "failures"],
        support: [],
      } as const satisfies Partial<Record<Permission, ReadonlyArray<keyof Overview>>>;
      for (const area of Struct.keys(areas)) {
        const admin = yield* addColleague(area, [area]);
        const figures = yield* inquiry(Reports.overview).pipe(asAdmin(admin));
        assert.deepStrictEqual(Array.sort(Struct.keys(figures), Order.String), [...areas[area]]);
      }
    }),
  );
});
