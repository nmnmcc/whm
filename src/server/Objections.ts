/**
 * Customers who say that an invoice is wrong. That opens a ticket like any other, and staff have some days to look into
 * it, in which the invoice is left alone. There is one ticket for each invoice, so that nobody puts off a payment again
 * and again.
 */
import { Array, Effect, Option, pipe, Predicate, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import { waitsUntil } from "#domain/Hold";
import type { InvoiceId } from "#domain/Ids";
import type { Objecting, Objection } from "#domain/Objections";
import { companyCountry } from "#domain/Settings";

import { Actor, contactId as contactOf } from "./Actor.ts";
import type { StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import { objections } from "./database/schema/index.ts";
import * as Holds from "./Holds.ts";
import * as Ledger from "./Ledger.ts";
import { Account, known, Office } from "./Operation.ts";
import * as Support from "./Support.ts";
import { wordingFor } from "./Wording.ts";

const ticketOf = Effect.fnUntraced(function* (id: InvoiceId) {
  const { read } = yield* Database;
  const { objection } = yield* known(
    read.query.invoices.findFirst({
      where: { id },
      columns: {},
      with: { objection: { columns: { number: true } } },
    }),
  );
  return objection;
});

/** The last day on which an invoice would be left alone, unless it is paid, or left alone for another reason until later. */
const quietUntil = ({ hold, status }: Pick<Ledger.Invoice, "hold" | "status">, days: number) =>
  Effect.map(Office, ({ today }) => {
    const until = CalendarDate.addDays(today, days);
    const isOurs = hold === null || hold._tag === "Postponed";
    return status === "unpaid" && isOurs && until > (waitsUntil(hold) ?? "") ? until : null;
  });

/** Whether the customer has objected to an invoice, or what would come of it. */
export const view = Effect.fn("Objections.view")(function* (invoice: Pick<Ledger.Invoice, "hold" | "id" | "status">) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const raised = yield* ticketOf(invoice.id);
  if (raised !== null) return { _tag: "Raised", ticket: raised.number } satisfies Objecting;
  if (settings.objections === null) return null;
  const { days, departmentId } = settings.objections;
  const { name } = yield* known(
    read.query.departments.findFirst({ where: { id: departmentId }, columns: { name: true } }),
  );
  return { _tag: "Possible", department: name, until: yield* quietUntil(invoice, days) } satisfies Objecting;
});

/** Opens the ticket in which staff look into what is wrong with an invoice, and leaves the invoice alone meanwhile. */
export const raise = Effect.fn("Objections.raise")(function* (
  id: InvoiceId,
  { expected, itemId, kind, message }: Objection,
  files: ReadonlyArray<StoredFile>,
) {
  const writer = yield* Writer;
  const { settings } = yield* Office;
  const { currency, customer } = yield* Account;
  const invoice = yield* Ledger.invoiceOf(id);
  // Customers do not know of drafts.
  if (invoice.number === null) return yield* new NotFound();
  if (settings.objections === null) return yield* Ledger.refuse("objections_off");
  if ((yield* ticketOf(id)) !== null) return yield* Ledger.refuse("invoice_objected");
  const line = yield* Option.match(Option.fromNullOr(itemId), {
    onNone: () => Effect.succeedNone,
    onSome: (wanted) =>
      Array.findFirst(invoice.items, (item) => item.id === wanted).pipe(
        Effect.fromOption,
        Effect.mapBoth({ onFailure: () => new NotFound(), onSuccess: Option.some }),
      ),
  });

  const contactId = contactOf(yield* Actor);
  const owner = yield* Support.ownerOf(contactId);
  const region = customer.address?.country ?? companyCountry(settings);
  const { format, messages } = wordingFor({ language: owner.language, region, timeZone: null }, settings);
  const { document, objection: said, vocabulary } = messages;
  const billed = Option.match(line, { onNone: () => invoice.total, onSome: ({ amount }) => amount });
  const facts = pipe(
    [
      Option.some([said.kind, vocabulary.objectionKind[kind]] as const),
      Option.map(line, ({ description }) => [document.description, description] as const),
      Option.some([document.amount, format.money({ amount: billed, currency })] as const),
      Option.map(Option.fromNullOr(expected), (amount) => [said.expected, format.money({ amount, currency })] as const),
    ],
    Array.getSomes,
    Array.map(([name, value]) => said.fact(name, value)),
  );
  const { days, departmentId } = settings.objections;
  const opened = yield* Support.begin(
    owner,
    { author: "customer", contactId },
    {
      departmentId,
      serviceId: Option.getOrNull(Option.flatMapNullishOr(line, ({ serviceId }) => serviceId)),
      priority: "medium",
      subject: said.subject(Ledger.nameOf(invoice)),
      message: `${Array.join(facts, "\n")}\n\n${message}`,
    },
    files,
  );
  yield* writer.insert(objections).values({ invoiceId: id, ticketId: opened.id });
  const until = yield* quietUntil(invoice, days);
  if (Predicate.isNotNull(until)) yield* Holds.question(invoice, until);
  return Struct.pick(opened, ["id", "number"]);
});
