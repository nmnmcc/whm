/**
 * What staff bill a customer for while they answer one of its tickets. It becomes a billable item like any other, at once
 * or as soon as the customer has accepted it. Work by the hour that they accept becomes a project.
 */
import { and, eq } from "drizzle-orm";
import { Array, Effect, Order, Struct } from "effect";

import type { CustomerSession } from "#domain/Access";
import type { Amount } from "#domain/Amount";
import { costOf, type TicketBill } from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import { type FeeInput, FeeTerms, type FeeView, validity } from "#domain/Fees";
import type { TicketFeeId, TicketId } from "#domain/Ids";
import type { TicketNumber } from "#domain/Support";
import * as Tax from "#domain/Tax";

import { Database, Writer } from "./database/Database.ts";
import { ticketBillables, ticketFees } from "./database/schema/index.ts";
import { type Fee, lineOf, standingOf } from "./Fees.ts";
import { refuse } from "./Ledger.ts";
import { Account, accountMoney, asked, first, known, Office, withAccount } from "./Operation.ts";
import * as Outlook from "./Outlook.ts";
import * as Payments from "./Payments.ts";
import * as Pricing from "./Pricing.ts";
import * as Projects from "./Projects.ts";
import * as Renewals from "./Renewals.ts";
import {
  asStaff,
  attend,
  heard,
  record,
  referenceOf,
  Requester,
  tellRequester,
  type Ticket,
  update,
} from "./Support.ts";

/** Runs something with the account whose ticket it is. Nobody else pays for anything. */
const forCustomer = <A, E, R>({ customerId }: Ticket, effect: Effect.Effect<A, E, R>) =>
  customerId === null ? refuse("ticket_without_customer") : withAccount(customerId)(effect);

/** Writes into the log what has become of something that costs money. */
const logged = Effect.fnUntraced(function* (
  _tag: "TicketBilled" | "TicketFeeAccepted" | "TicketFeeDeclined" | "TicketFeeProposed" | "TicketFeeWithdrawn",
  ticket: Ticket,
  description: string,
  amount: Amount,
) {
  yield* record(ticket, { _tag, ...referenceOf(ticket), description, amount: yield* accountMoney(amount) }, ticket);
});

/** Bills the customer of a ticket for an amount, and keeps in which ticket that was. */
const charge = Effect.fnUntraced(function* ({ id }: Ticket, { amount, description, invoicing, taxable }: TicketBill) {
  const writer = yield* Writer;
  const made = yield* Renewals.charge([{ description, worth: { _tag: "Fixed", amount }, taxable }], invoicing);
  yield* writer.insert(ticketBillables).values(Array.map(made, (billableId) => ({ billableId, ticketId: id })));
});

export const bill = Effect.fn("TicketBills.bill")(function* (id: TicketId, input: TicketBill) {
  yield* asStaff(id, (ticket) =>
    forCustomer(
      ticket,
      Effect.gen(function* () {
        yield* charge(ticket, input);
        yield* logged("TicketBilled", ticket, input.description, input.amount);
      }),
    ),
  );
});

/** Proposes paid work to the customer of a ticket, who hears of it. The ticket waits for them then. */
export const propose = Effect.fn("TicketBills.propose")(function* (id: TicketId, input: FeeInput) {
  yield* asStaff(id, (ticket, adminId) =>
    forCustomer(
      ticket,
      Effect.gen(function* () {
        const writer = yield* Writer;
        const { today } = yield* Office;
        if (input.terms._tag === "Hours") yield* Projects.switchedOn;
        const { id: feeId } = yield* known(
          first(
            writer
              .insert(ticketFees)
              .values({ ...input, ticketId: id, adminId, validUntil: CalendarDate.addDays(today, validity) })
              .returning({ id: ticketFees.id }),
          ),
        );
        // Whoever proposes it hears what is said of it.
        yield* attend(id, adminId);
        yield* update(id, { status: "answered" });
        // Those who only get copies cannot accept anything.
        yield* tellRequester({ ...ticket, copies: [] }, { _tag: "TicketFee", feeId });
        yield* logged("TicketFeeProposed", ticket, input.description, costOf(input.terms));
      }),
    ),
  );
});

/** Something that was proposed in a ticket and that nobody has answered, locked until the operation ends. */
const open = Effect.fnUntraced(function* (ticket: Ticket, id: TicketFeeId) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const fee = yield* asked(
    first(
      writer
        .select()
        .from(ticketFees)
        .where(and(eq(ticketFees.id, id), eq(ticketFees.ticketId, ticket.id)))
        .for("update"),
    ),
  );
  return standingOf(fee, today) === "offered" ? fee : yield* refuse("fee_closed");
});

const settle = ({ id }: Fee, state: "accepted" | "declined" | "withdrawn") =>
  Writer.use((writer) => writer.update(ticketFees).set({ state }).where(eq(ticketFees.id, id)));

/** Takes back what nobody has answered yet. */
export const withdraw = Effect.fn("TicketBills.withdraw")(function* (id: TicketId, feeId: TicketFeeId) {
  yield* asStaff(id, (ticket) =>
    forCustomer(
      ticket,
      Effect.gen(function* () {
        const fee = yield* open(ticket, feeId);
        yield* settle(fee, "withdrawn");
        yield* logged("TicketFeeWithdrawn", ticket, fee.description, costOf(fee.terms));
      }),
    ),
  );
});

/** Accepts paid work in one's own ticket. */
export const accept = Effect.fn("TicketBills.accept")(function* (number: TicketNumber, id: TicketFeeId) {
  const { find } = yield* Requester;
  const ticket = yield* find(number);
  const fee = yield* open(ticket, id);
  const { adminId, description, dueOn, taxable, terms } = fee;
  yield* settle(fee, "accepted");
  yield* FeeTerms.match(terms, {
    Fixed: ({ amount, invoicing }) => charge(ticket, { description, amount, taxable, invoicing }),
    Hours: ({ rate }) =>
      Projects.agree(ticket, { title: description, assigneeId: adminId, dueOn, rate, limit: costOf(terms) }),
  });
  yield* heard(ticket);
  yield* logged("TicketFeeAccepted", ticket, description, costOf(terms));
});

/** Declines paid work in one's own ticket. */
export const decline = Effect.fn("TicketBills.decline")(function* (number: TicketNumber, id: TicketFeeId) {
  const { find } = yield* Requester;
  const ticket = yield* find(number);
  const fee = yield* open(ticket, id);
  yield* settle(fee, "declined");
  yield* heard(ticket);
  yield* logged("TicketFeeDeclined", ticket, fee.description, costOf(fee.terms));
});

/** The invoice on which an amount will be that is accepted today, as far as somebody can know. */
const invoiceOf = Effect.fnUntraced(function* (terms: FeeTerms, total: Amount, session: CustomerSession) {
  if (terms._tag === "Hours" || terms.invoicing === "held") return null;
  const { today } = yield* Office;
  const chargedFor = yield* Payments.charged;
  const [next] =
    terms.invoicing === "now"
      ? [{ invoicedOn: today, day: today, methods: chargedFor(null, total) }]
      : Array.sort(
          yield* Outlook.invoiced(session),
          Order.mapInput(Order.String, ({ invoicedOn }: { readonly invoicedOn: string }) => invoicedOn),
        );
  if (next === undefined) return null;
  const [method] = next.methods;
  return {
    issuedOn: next.invoicedOn,
    dueOn: next.day,
    method: method === undefined ? null : method.name === "" ? method.label : method.name,
  } satisfies FeeView["invoice"];
});

/** All that a customer reads before they accept something in their ticket. */
export const view = Effect.fn("TicketBills.view")(function* (
  number: TicketNumber,
  id: TicketFeeId,
  session: CustomerSession,
) {
  const { read } = yield* Database;
  const { find } = yield* Requester;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const { id: ticketId } = yield* find(number);
  const { proposer, ...fee } = yield* asked(
    read.query.ticketFees.findFirst({ where: { id, ticketId }, with: { proposer: { columns: { name: true } } } }),
  );
  const { taxes: policy, wording } = yield* Pricing.buyerOf(customer);
  const lines = [lineOf(fee)];
  const { subtotal, total } = Tax.compute(policy, lines);
  const { currency } = yield* accountMoney(total);
  return {
    ...Struct.pick(fee, ["id", "description", "details", "terms", "dueOn", "validUntil"]),
    standing: standingOf(fee, today),
    proposer: proposer?.name ?? null,
    currency,
    subtotal,
    taxes: Tax.charges(policy, lines, wording.translate),
    taxInclusive: policy.inclusive,
    total,
    invoice: yield* invoiceOf(fee.terms, total, session),
  } satisfies FeeView;
});
