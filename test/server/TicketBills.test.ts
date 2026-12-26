import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { TicketBill } from "#domain/Fees";
import type { AdminId, CustomerId, ProjectId, TicketFeeId, TicketId } from "#domain/Ids";
import type { TicketNumber } from "#domain/Support";
import * as Tax from "#domain/Tax";
import { ContactPermission, type Invoicing } from "#domain/Vocabulary";
import * as BillableList from "#server/BillableList";
import { Database } from "#server/database/Database";
import * as Filing from "#server/Filing";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as ProjectList from "#server/ProjectList";
import * as Projects from "#server/Projects";
import * as ProjectTime from "#server/ProjectTime";
import * as Support from "#server/Support";
import * as TicketBills from "#server/TicketBills";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const charge = (admin: AdminId, ticket: TicketId, values: Pick<TicketBill, "terms"> & Partial<TicketBill>) =>
  operation(TicketBills.bill(ticket, { description: "New design", taxable: true, offer: null, ...values })).pipe(
    Desk.asAdmin(admin),
  );

const byAmount = (amount: number, invoicing: Invoicing = "next", quantity = 1): TicketBill["terms"] => ({
  _tag: "Fixed",
  unitPrice: Amount.Price.make(amount),
  quantity,
  invoicing,
});
const byHours = (hours: number, rate: number): TicketBill["terms"] => ({
  _tag: "Hours",
  hours,
  rate: Amount.Price.make(rate),
});

const bill = (admin: AdminId, ticket: TicketId, invoicing: Invoicing, description = "Moving the site") =>
  charge(admin, ticket, { description, terms: byAmount(4000, invoicing) });

const propose = (
  admin: AdminId,
  ticket: TicketId,
  terms: TicketBill["terms"],
  values: Partial<TicketBill["offer"]> = {},
) => charge(admin, ticket, { terms, offer: { details: "The first page and the shop.", dueOn: null, ...values } });

/** What was billed in a ticket: first what is not planned, and at last what is over. */
const billedIn = (ticketId: TicketId) =>
  Effect.map(inquiry(BillableList.list({ ticketId })), ({ entries }) => Array.map(entries, Struct.get("description")));

type Answer = typeof TicketBills.accept | typeof TicketBills.decline;

/** Answers the last thing that was proposed in a ticket. */
const respond = (id: CustomerId, number: TicketNumber, answer: Answer) =>
  Effect.gen(function* () {
    const fee = yield* lastOf(id, number);
    return yield* World.onAccount(id, Support.asCustomer(answer(number, fee.id)));
  });

const lastOf = (id: CustomerId, number: TicketNumber) =>
  Effect.flatMap(Desk.view(id, number), ({ fees }) => known(Effect.succeed(fees.at(-1))));

const feeOf = (
  id: CustomerId,
  number: TicketNumber,
  fee: TicketFeeId,
  permissions: ReadonlyArray<ContactPermission> = ContactPermission.literals,
) => inquiry(ofAccount(id)(Support.asCustomer(TicketBills.view(number, fee, World.contactOf(id, permissions)))));

const standings = (id: CustomerId, number: TicketNumber) =>
  Effect.map(Desk.view(id, number), ({ fees }) => Array.map(fees, Struct.get("standing")));

const said = (admin: AdminId, id: TicketId) =>
  Effect.map(Desk.staffView(admin, id), ({ events }) =>
    Array.filter(
      Array.map(events, ({ activity }) => activity._tag),
      String.startsWith("TicketFee"),
    ),
  );

/** A customer with a ticket that Ada answers. */
const office = Effect.gen(function* () {
  yield* World.setDay("2026-03-02");
  yield* World.setRules({ projects: true });
  const ada = yield* Desk.addAdmin("Ada");
  const desk = yield* Desk.addDepartment("Desk");
  const { id } = yield* World.addCustomer();
  return { ada, desk, id, ticket: yield* Desk.open(id, desk) };
});

layer(World.layer, { buildPerTest: true })("Paid work in a ticket", (test) => {
  test.effect("is billed once the customer has accepted it, and only then", () =>
    Effect.gen(function* () {
      const { ada, id, ticket } = yield* office;
      const billed = Effect.map(inquiry(BillableList.list({ customerId: id })), ({ entries }) =>
        Array.map(entries, ({ description, plan }) => [description, plan?._tag ?? null]),
      );
      const told = yield* Desk.telling(propose(ada, ticket.id, byAmount(4000)));
      assert.deepStrictEqual(told, ["TicketFee to Customer"]);
      assert.strictEqual(yield* Desk.status(ticket.id), "answered");
      assert.deepStrictEqual(yield* billed, []);

      const { id: fee } = yield* lastOf(id, ticket.number);
      World.isWith(yield* feeOf(id, ticket.number, fee), {
        description: "New design",
        details: "The first page and the shop.",
        standing: "offered",
        proposer: "Ada",
        total: Amount.Amount.make(4000),
        validUntil: CalendarDate.make("2026-03-16"),
      });

      const heard = yield* Desk.telling(respond(id, ticket.number, TicketBills.accept));
      assert.deepStrictEqual(heard, ["StaffTicketNews to Person"]);
      assert.strictEqual(yield* Desk.status(ticket.id), "open");
      assert.deepStrictEqual(yield* billed, [["New design", "NextInvoice"]]);
      assert.deepStrictEqual(yield* standings(id, ticket.number), ["accepted"]);
      assert.strictEqual(yield* Desk.answerOf(respond(id, ticket.number, TicketBills.accept)), "fee_closed");
      assert.deepStrictEqual(yield* said(ada, ticket.id), ["TicketFeeAccepted", "TicketFeeProposed"]);
    }),
  );

  test.effect("names the invoice on which it will be, if that is known", () =>
    Effect.gen(function* () {
      const { ada, id, ticket } = yield* office;
      const invoiceOf = (terms: TicketBill["terms"]) =>
        Effect.gen(function* () {
          yield* propose(ada, ticket.id, terms);
          const { id: fee } = yield* lastOf(id, ticket.number);
          const { invoice } = yield* feeOf(id, ticket.number, fee);
          return invoice?.issuedOn ?? null;
        });
      assert.strictEqual(yield* invoiceOf(byAmount(4000, "now")), "2026-03-02");
      assert.isNull(yield* invoiceOf(byAmount(4000, "held")));
      assert.isNull(yield* invoiceOf(byAmount(4000, "next")));
      assert.isNull(yield* invoiceOf(byHours(1, 5000)));
    }),
  );

  test.effect("names what is charged for it only to whoever sees the invoices", () =>
    Effect.gen(function* () {
      const { ada, id, ticket } = yield* office;
      yield* World.addPayMethod(id);
      yield* propose(ada, ticket.id, byAmount(4000, "now"));
      const { id: fee } = yield* lastOf(id, ticket.number);
      World.isWith((yield* feeOf(id, ticket.number, fee)).invoice ?? undefined, { method: "4242" });
      const told = yield* feeOf(id, ticket.number, fee, ["support"]);
      World.isWith(told.invoice ?? undefined, { issuedOn: "2026-03-02", method: null });
    }),
  );

  test.effect("by the hour becomes a project, on which no more is billed than was accepted", () =>
    Effect.gen(function* () {
      const { ada, id, ticket } = yield* office;
      const who = { id: ada, permissions: ["all"] } as const;
      const viewed = (project: ProjectId) => inquiry(Projects.view(project, who)).pipe(Desk.asAdmin(ada));
      yield* propose(ada, ticket.id, byHours(2, 5000), { dueOn: CalendarDate.make("2026-04-01") });
      yield* respond(id, ticket.number, TicketBills.accept);
      const { read } = yield* Database;
      const { id: project } = yield* known(read.query.projects.findFirst({ where: { customerId: id } }));
      const agreed = yield* viewed(project);
      World.isWith(agreed, { title: "New design", dueOn: CalendarDate.make("2026-04-01") });
      assert.deepStrictEqual(Array.map(agreed.tickets ?? [], Struct.get("id")), [ticket.id]);
      const terms = { _tag: "Hours", rate: Amount.Price.make(5000) } as const;
      assert.deepStrictEqual(agreed.costs, { terms, hours: 2 });
      World.isWith(agreed.billing ?? {}, { rate: 5000, billed: 0 });

      const work = (minutes: number) =>
        Effect.gen(function* () {
          const endedAt = yield* DateTime.now;
          const startedAt = DateTime.subtract(endedAt, { minutes });
          const entry = yield* operation(
            ProjectTime.enter(
              project,
              { adminId: ada, taskId: null, span: { _tag: "Clock", startedAt, endedAt }, note: "", isCharged: true },
              who,
            ),
          ).pipe(Desk.asAdmin(ada));
          return yield* operation(
            ProjectTime.bill(
              project,
              { entries: [entry], rate: Amount.Price.make(5000), taxable: true, invoicing: "now" },
              who,
            ),
          ).pipe(Desk.asAdmin(ada), Desk.answerOf);
        });
      assert.strictEqual(yield* work(90), "done");
      assert.strictEqual(yield* work(45), "agreed_limit");
      assert.strictEqual(yield* work(30), "done");
      World.isWith((yield* viewed(project)).billing ?? {}, { billed: 10_000 });

      yield* propose(ada, ticket.id, byHours(1.1, 5000));
      yield* respond(id, ticket.number, TicketBills.accept);
      assert.deepStrictEqual((yield* viewed(project)).costs, { terms, hours: 3.1 });
      assert.strictEqual(yield* work(60), "done");

      // Each hour is billed at the rate that was accepted for it.
      yield* propose(ada, ticket.id, byHours(1, 6000));
      yield* respond(id, ticket.number, TicketBills.accept);
      assert.strictEqual((yield* viewed(project)).costs.hours, 3.1);
      const { entries } = yield* inquiry(ProjectList.list({ ticketId: ticket.id })).pipe(Desk.asAdmin(ada));
      assert.lengthOf(entries, 2);
    }),
  );

  test.effect("can be declined, is taken back, and expires", () =>
    Effect.gen(function* () {
      const { ada, id, ticket } = yield* office;
      yield* propose(ada, ticket.id, byAmount(1000));
      yield* respond(id, ticket.number, TicketBills.decline);
      yield* propose(ada, ticket.id, byAmount(2000));
      const second = yield* lastOf(id, ticket.number);
      const withdraw = operation(TicketBills.withdraw(ticket.id, second.id)).pipe(Desk.asAdmin(ada));
      yield* withdraw;
      assert.strictEqual(yield* Desk.answerOf(withdraw), "fee_closed");
      yield* propose(ada, ticket.id, byAmount(3000));
      yield* World.setDay("2026-03-16");
      assert.deepStrictEqual(yield* standings(id, ticket.number), ["declined", "withdrawn", "offered"]);
      yield* World.setDay("2026-03-17");
      assert.deepStrictEqual(yield* standings(id, ticket.number), ["declined", "withdrawn", "expired"]);
      assert.strictEqual(yield* Desk.answerOf(respond(id, ticket.number, TicketBills.accept)), "fee_closed");
      assert.deepStrictEqual((yield* inquiry(BillableList.list({ customerId: id }))).entries, []);
    }),
  );

  test.effect("is for the customer to whom it was proposed", () =>
    Effect.gen(function* () {
      const { ada, desk, id, ticket } = yield* office;
      const { id: stranger } = yield* World.addCustomer("Eve");
      yield* propose(ada, ticket.id, byAmount(1000));
      const { id: fee } = yield* lastOf(id, ticket.number);
      const other = yield* Desk.open(id, desk);
      assert.strictEqual(yield* Desk.answerOf(feeOf(stranger, ticket.number, fee)), "NotFound");
      assert.strictEqual(yield* Desk.answerOf(feeOf(id, other.number, fee)), "NotFound");
      const guest = yield* Desk.openAsGuest(desk);
      assert.strictEqual(yield* Desk.answerOf(propose(ada, guest.id, byAmount(1000))), "ticket_without_customer");
      // It goes along into a ticket of the same customer, and to nobody else.
      yield* operation(Filing.merge({ tickets: [other.id, ticket.id] })).pipe(Desk.asAdmin(ada));
      const { fees } = yield* Desk.view(id, ticket.number);
      assert.deepStrictEqual(Array.map(fees, Struct.get("id")), [fee]);
      const { id: merged } = yield* Desk.staffView(ada, other.id);
      const owner = { customerId: stranger, contactId: null };
      // Staff read that before they give the ticket away. To another contact it stays.
      const foreseen = (to: typeof stranger) =>
        Filing.foreseeMove(merged, { ...owner, customerId: to }).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* foreseen(stranger), [{ _tag: "Proposals", count: 1 }]);
      assert.deepStrictEqual(yield* foreseen(id), []);
      assert.lengthOf((yield* Desk.staffView(ada, merged)).fees, 1);
      yield* operation(Filing.move(merged, owner)).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual((yield* Desk.staffView(ada, merged)).fees, []);
    }),
  );

  test.effect("by the hour needs projects", () =>
    Effect.gen(function* () {
      const { ada, ticket } = yield* office;
      yield* World.setRules({ projects: false });
      assert.strictEqual(yield* Desk.answerOf(propose(ada, ticket.id, byHours(1, 5000))), "projects_disabled");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Billing from a ticket", (test) => {
  test.effect("makes billable items that are invoiced as staff say", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const desk = yield* Desk.addDepartment("Desk");
      const { id } = yield* World.addCustomer();
      const ticket = yield* Desk.open(id, desk);
      yield* bill(ada, ticket.id, "held", "Later");
      yield* bill(ada, ticket.id, "now", "At once");
      yield* bill(ada, ticket.id, "next", "Next time");
      const { entries } = yield* inquiry(BillableList.list({ customerId: id }));
      assert.deepStrictEqual(
        Array.map(entries, ({ description, plan }) => [description, plan?._tag ?? null]),
        [
          ["Later", "Held"],
          ["Next time", "NextInvoice"],
          ["At once", null],
        ],
      );
      // The ticket names them, and one that takes it in as well. Whoever gets it next has nothing to do with them.
      const all = ["Later", "Next time", "At once"];
      assert.deepStrictEqual(yield* billedIn(ticket.id), all);
      const other = yield* Desk.open(id, desk);
      assert.deepStrictEqual(yield* billedIn(other.id), []);
      const merged = yield* operation(Filing.merge({ tickets: [ticket.id, other.id] })).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* billedIn(merged), all);
      const { id: stranger } = yield* World.addCustomer("Sam");
      yield* operation(Filing.move(merged, { customerId: stranger, contactId: null })).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* billedIn(merged), []);
      const unpaid = yield* World.unpaid(id);
      assert.deepStrictEqual(
        Array.map(unpaid, ({ items }) => Array.map(items, ({ amount, description }) => `${description} ${amount}`)),
        [["At once 4000"]],
      );
      const { events } = yield* Desk.staffView(ada, ticket.id);
      const billed = Array.filter(events, ({ activity }) => activity._tag === "TicketBilled");
      assert.lengthOf(billed, 3);
    }),
  );

  test.effect("says how many it are where there is more than one", () =>
    Effect.gen(function* () {
      const { ada, id, ticket } = yield* office;
      yield* charge(ada, ticket.id, { description: "Restored page", terms: byAmount(1500, "now", 3) });
      const unpaid = yield* World.unpaid(id);
      assert.deepStrictEqual(
        Array.map(unpaid, ({ items }) => Array.map(items, Struct.pick(["amount", "description"]))),
        [[{ amount: 4500, description: "3 × Restored page" }]],
      );
      yield* propose(ada, ticket.id, byAmount(1500, "next", 2));
      const { description, total } = yield* lastOf(id, ticket.number);
      assert.deepStrictEqual([description, total.amount], ["2 × New design", 3000]);
    }),
  );

  test.effect("makes a project of hours that nobody has to accept any more", () =>
    Effect.gen(function* () {
      const { ada, id, ticket } = yield* office;
      assert.deepStrictEqual(yield* Desk.telling(charge(ada, ticket.id, { terms: byHours(3, 5000) })), []);
      const { read } = yield* Database;
      const project = yield* known(read.query.projects.findFirst({ where: { customerId: id } }));
      World.isWith(project, { title: "New design", terms: { _tag: "Hours", rate: 5000 }, hours: 3 });
      assert.deepStrictEqual(yield* billedIn(ticket.id), []);
      assert.deepStrictEqual(yield* said(ada, ticket.id), []);
    }),
  );

  test.effect("tells staff which taxes the customer pays, and when they are invoiced next", () =>
    Effect.gen(function* () {
      const { ada, desk, id, ticket } = yield* office;
      const payer = (of: TicketId) => inquiry(TicketBills.payer(of)).pipe(Desk.asAdmin(ada));
      const { taxes, ...before } = yield* payer(ticket.id);
      World.isWith(before, { language: "en", nextInvoiceOn: null });
      assert.isTrue(Tax.isFree(taxes));
      yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const { nextInvoiceOn } = yield* payer(ticket.id);
      assert.strictEqual(nextInvoiceOn, "2026-03-19");
      const guest = yield* Desk.openAsGuest(desk);
      assert.strictEqual(yield* Desk.answerOf(payer(guest.id)), "ticket_without_customer");
      const elsewhere = yield* Desk.addAdmin("Grace", [yield* Desk.addDepartment("Sales")]);
      const asked = inquiry(TicketBills.payer(ticket.id)).pipe(Desk.asAdmin(elsewhere));
      assert.strictEqual(yield* Desk.answerOf(asked), "NotFound");
    }),
  );

  test.effect("needs a customer, and a ticket that whoever bills sees", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const desk = yield* Desk.addDepartment("Desk");
      const sales = yield* Desk.addDepartment("Sales");
      const grace = yield* Desk.addAdmin("Grace", [sales]);
      const guest = yield* Desk.openAsGuest(desk);
      assert.strictEqual(yield* Desk.answerOf(bill(ada, guest.id, "next")), "ticket_without_customer");
      const { id } = yield* World.addCustomer();
      const ticket = yield* Desk.open(id, desk);
      assert.strictEqual(yield* Desk.answerOf(bill(grace, ticket.id, "next")), "NotFound");
      assert.deepStrictEqual((yield* inquiry(BillableList.list({ customerId: id }))).entries, []);
    }),
  );
});
