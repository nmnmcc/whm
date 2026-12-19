/** The records of domains. The registrars are spoken to by jobs. */
import { and, eq, getColumns } from "drizzle-orm";
import { Effect, Predicate, Schema } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { Years } from "#domain/Cart";
import { DomainId } from "#domain/Ids";
import { RegistrarName } from "#domain/Modules";
import { Registrant } from "#domain/Registrant";
import { Notes } from "#domain/Text";
import { DomainStatus, isLiveDomain } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Invoices from "./Invoices.ts";
import { registrar } from "./Jobs.ts";
import { Account, asked, auditAccount, known } from "./Operation.ts";

export type Domain = typeof tables.domains.$inferSelect;

const find = (id: DomainId) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { customer } = yield* Account;
    return yield* read.query.domains.findFirst({ where: { id, customerId: customer.id } });
  });

/** A domain of the account. */
export const domainOf = (id: DomainId) => asked(find(id));

/** A domain of the account that another record refers to. */
export const domainFrom = (id: DomainId) => known(find(id));

/** A domain as the log refers to it. */
export const reference = ({ id, name }: Pick<Domain, "id" | "name">) => ({ domainId: id, domain: name });

export const update = (id: DomainId, values: Partial<typeof tables.domains.$inferInsert>) =>
  Writer.use((writer) => writer.update(tables.domains).set(values).where(eq(tables.domains.id, id)));

/**
 * For how many more years a domain is paid than its registrar knows of. The
 * two days they count from may differ a little, such as by a time zone.
 */
export const yearsOwed = (expiresOn: CalendarDate.CalendarDate, nextDue: CalendarDate.CalendarDate): number =>
  Math.round(CalendarDate.daysUntil(expiresOn, nextDue) / 365.25);

/** Whether years are paid for that the registrar has not been asked for yet. */
export const awaitsRenewal = ({ status, expiresOn, nextDue }: Pick<Domain, "expiresOn" | "nextDue" | "status">) =>
  (isLiveDomain(status) || status === "expired") && Predicate.isNotNull(expiresOn) && yearsOwed(expiresOn, nextDue) > 0;

/**
 * The days of a domain whose registrar says when it expires. That day counts
 * for the customer too, unless other years are paid for, or invoiced, than
 * the registrar knows of.
 */
export const expiring = (
  { nextDue, nextInvoice }: Pick<Domain, "nextDue" | "nextInvoice">,
  expiresOn: CalendarDate.CalendarDate,
) =>
  nextInvoice === nextDue && yearsOwed(expiresOn, nextDue) === 0
    ? { expiresOn, nextDue: expiresOn, nextInvoice: expiresOn }
    : { expiresOn };

/** Gives a domain the time that is paid for, and has its registrar do the same. */
export const paid = Effect.fn("Domains.paid")(function* (id: DomainId) {
  const { read } = yield* Database;
  const domain = yield* domainFrom(id);
  const lines = yield* read.query.invoiceItems.findMany({ where: { domainId: id, invoice: { status: "paid" } } });
  const days = Invoices.advance(domain, lines);
  yield* update(id, days);
  if (domain.status === "pending") yield* registrar(id, domain.kind);
  if (awaitsRenewal({ ...domain, ...days })) yield* registrar(id, "renew");
});

/** Takes the unpaid renewals of a domain off their invoices. */
const unbill = Effect.fnUntraced(function* ({ id, nextInvoice }: Domain) {
  const { read } = yield* Database;
  const { invoiceItems: items, invoices } = tables;
  const lines = yield* read
    .select(getColumns(items))
    .from(items)
    .innerJoin(invoices, eq(invoices.id, items.invoiceId))
    .where(and(eq(items.domainId, id), eq(items.kind, "domain_renew"), eq(invoices.status, "unpaid")));
  yield* Invoices.unbill(lines);
  yield* update(id, { nextInvoice: Invoices.resumeAt(nextInvoice, lines) });
});

/** Records that a domain cannot be renewed here any more. Nothing more is billed for it. */
export const ended = Effect.fn("Domains.ended")(function* (
  domain: Domain,
  status: "cancelled" | "expired" | "transferred_away",
) {
  yield* unbill(domain);
  yield* update(domain.id, { status });
});

/** Turns the renewal of a domain on or off. A renewal that is not paid yet is withdrawn. */
export const setAutoRenew = Effect.fn("Domains.setAutoRenew")(function* (id: DomainId, on: boolean) {
  const domain = yield* domainOf(id);
  if (domain.autoRenew === on) return;
  yield* update(id, { autoRenew: on });
  if (!on) yield* unbill(domain);
  yield* auditAccount({ _tag: "AutoRenewChanged", ...reference(domain), on });
});

export const Edit = Schema.Struct({
  id: DomainId,
  /** The module that manages it; staff do if there is none. */
  registrar: Schema.NullOr(RegistrarName),
  status: DomainStatus,
  years: Years,
  expiresOn: Schema.NullOr(CalendarDate.CalendarDate),
  /** Left out if it shall stay. */
  nextDue: Schema.optionalKey(CalendarDate.CalendarDate),
  registrant: Registrant,
  idProtection: Schema.Boolean,
  notes: Notes,
});

/** Changes the record of a domain, and nothing at its registrar. */
export const edit = Effect.fn("Domains.edit")(function* ({ id, nextDue, ...values }: typeof Edit.Type) {
  const domain = yield* domainOf(id);
  yield* update(id, { ...values, ...(nextDue === undefined ? {} : { nextDue, nextInvoice: nextDue }) });
  yield* auditAccount({ _tag: "DomainEdited", ...reference(domain) });
});
