/** The records of domains. The registrars are spoken to by jobs. */
import { and, eq, getColumns } from "drizzle-orm";
import { Effect, Predicate, Schema } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { Years } from "#domain/Cart";
import { DomainId } from "#domain/Ids";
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

/** Whether time is paid for that the registrar has not been asked for yet. */
export const awaitsRenewal = ({ status, expiresOn, nextDue }: Pick<Domain, "expiresOn" | "nextDue" | "status">) =>
  isLiveDomain(status) && Predicate.isNotNull(expiresOn) && CalendarDate.isBefore(expiresOn, nextDue);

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

/** Turns the renewal of a domain on or off. A renewal that is not paid yet is withdrawn. */
export const setAutoRenew = Effect.fn("Domains.setAutoRenew")(function* (id: DomainId, on: boolean) {
  const { read } = yield* Database;
  const domain = yield* domainOf(id);
  if (domain.autoRenew === on) return;
  const { invoiceItems: items, invoices } = tables;
  const lines = on
    ? []
    : yield* read
        .select(getColumns(items))
        .from(items)
        .innerJoin(invoices, eq(invoices.id, items.invoiceId))
        .where(and(eq(items.domainId, id), eq(items.kind, "domain_renew"), eq(invoices.status, "unpaid")));
  yield* Invoices.unbill(lines);
  yield* update(id, { autoRenew: on, nextInvoice: Invoices.resumeAt(domain.nextInvoice, lines) });
  yield* auditAccount({ _tag: "AutoRenewChanged", ...reference(domain), on });
});

export const Edit = Schema.Struct({
  id: DomainId,
  /** The module that manages it; staff do if there is none. */
  registrar: Schema.NullOr(Schema.NonEmptyString),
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
