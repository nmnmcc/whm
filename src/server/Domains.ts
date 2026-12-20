/** The records of domains. The registrars are spoken to by jobs. */
import { eq } from "drizzle-orm";
import { Array, Effect, Predicate, Struct } from "effect";

import { DomainAction } from "#domain/Activity";
import * as CalendarDate from "#domain/CalendarDate";
import type {
  DomainEdit,
  DomainFilter,
  DomainView,
  StaffDomainEntry,
  StaffDomainFilter,
  StaffDomainView,
} from "#domain/Domains";
import type { CustomerId, DomainId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import { HandWork } from "#domain/Todos";
import { isLiveDomain } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import * as Invoices from "./Invoices.ts";
import { registrar } from "./Jobs.ts";
import { Account, asked, auditAccount, known, Office, withAccount } from "./Operation.ts";
import { addressLines } from "./Places.ts";
import { ofOrder, ofPayer, payerFrom } from "./Reference.ts";
import * as Taxes from "./Taxes.ts";
import * as Todos from "./Todos.ts";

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

/** Takes off the list of the staff what is not to be done about a domain any more. */
export const settle = Effect.fnUntraced(function* (id: DomainId) {
  const domain = yield* domainFrom(id);
  yield* Todos.finish(
    id,
    Array.filter(HandWork.literals, (work) => !isPossible(work, domain)),
  );
});

/** A domain and whose it is, for whoever knows only its ID. */
export const subjectOf = Effect.fn("Domains.subjectOf")((id: DomainId) =>
  Database.use(({ read }) =>
    asked(read.query.domains.findFirst({ where: { id }, columns: { id: true, customerId: true } })),
  ),
);

/** Runs an effect on the locked account of the customer whose domain it is. */
export const withOwnerOf =
  (id: DomainId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(subjectOf(id), ({ customerId }) => withAccount(customerId)(effect));

/** Whether an action makes sense for a domain as it is now. */
export const isPossible = (
  action: DomainAction,
  domain: Pick<Domain, "expiresOn" | "kind" | "nextDue" | "status">,
): boolean => {
  const { kind, status } = domain;
  const isLive = isLiveDomain(status);
  return {
    register: status === "pending" && kind === "register",
    transfer: status === "pending" && kind === "transfer",
    renew: awaitsRenewal(domain),
    sync: isLive || status === "expired" || status === "pending_transfer",
    nameservers: isLive,
    lock: isLive,
    unlock: isLive,
    authCode: isLive,
  }[action];
};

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
  const lines = yield* read.query.invoiceItems.findMany({ where: { domainId: id, invoice: Invoices.settled } });
  const days = Invoices.advance(domain, lines);
  yield* update(id, days);
  if (domain.status === "pending") yield* registrar(id, domain.kind);
  if (awaitsRenewal({ ...domain, ...days })) yield* registrar(id, "renew");
});

/** Has a domain billed again from the first day of the lines that were withdrawn. */
export const rebill = ({ id, nextInvoice }: Pick<Domain, "id" | "nextInvoice">, lines: ReadonlyArray<Invoices.Item>) =>
  update(id, { nextInvoice: Invoices.resumeAt(nextInvoice, lines) });

/** Takes the unpaid renewals of a domain off their invoices. */
const unbill = Effect.fnUntraced(function* (domain: Domain) {
  const { read } = yield* Database;
  const lines = yield* read.query.invoiceItems.findMany({
    where: { domainId: domain.id, kind: "domain_renew", invoice: { status: "unpaid" } },
  });
  yield* Invoices.unbill(lines);
  yield* rebill(domain, lines);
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

/** Changes the record of a domain, and nothing at its registrar. */
export const edit = Effect.fn("Domains.edit")(function* (id: DomainId, { agreed, nextDue, ...values }: DomainEdit) {
  const domain = yield* domainOf(id);
  yield* update(id, {
    ...values,
    recurringAmount: agreed,
    ...(nextDue === undefined ? {} : { nextDue, nextInvoice: nextDue }),
  });
  yield* settle(id);
  yield* auditAccount({ _tag: "DomainEdited", ...reference(domain) });
});

const select = Effect.fnUntraced(function* ({
  before,
  customerId,
  endsBefore,
  orderId,
  search,
  status,
}: StaffDomainFilter) {
  const { read } = yield* Database;
  return yield* read.query.domains.findMany({
    where: {
      id: after(before),
      customerId: given(customerId),
      orderId: given(orderId),
      status: given(status),
      OR: given(
        endsBefore === undefined
          ? undefined
          : [{ status: "grace" }, { status: "active", autoRenew: false, expiresOn: { lt: endsBefore } }],
      ),
      RAW: (domain) => given(matching(search, searchable.domain(domain))),
    },
    columns: {
      id: true,
      name: true,
      status: true,
      expiresOn: true,
      nextDue: true,
      autoRenew: true,
      years: true,
      recurringAmount: true,
      registrar: true,
    },
    with: { customer: ofPayer },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

type Found = Effect.Success<ReturnType<typeof select>>[number];

/** Domains are taxed all or none. */
const taxed = Effect.map(Office, ({ settings }) => ({ taxable: settings.taxDomains }));

const entriesOf = Effect.fnUntraced(function* (found: ReadonlyArray<Found>) {
  const taxation = yield* Taxes.now;
  const what = yield* taxed;
  return Array.map(found, ({ recurringAmount, customer: payer, ...domain }): StaffDomainEntry => {
    const { customer, due } = payerFrom(payer, taxation);
    return { ...domain, recurring: due(recurringAmount, what), customer };
  });
});

/** The domains that match, the newest first. */
export const staffList = Effect.fn("Domains.staffList")(function* (filter: StaffDomainFilter) {
  return pageOf(yield* entriesOf(yield* select(filter)));
});

/** The domains of the account, the newest first. */
export const list = Effect.fn("Domains.list")(function* (filter: DomainFilter) {
  const { customer } = yield* Account;
  const entries = yield* entriesOf(yield* select({ ...filter, customerId: customer.id }));
  return pageOf(Array.map(entries, Struct.omit(["customer", "registrar"])));
});

/** What customers do with their domains by themselves. */
const forCustomers = DomainAction.pick(["nameservers", "lock", "unlock", "authCode"]);

const details = Effect.fnUntraced(function* (
  id: DomainId,
  actions: ReadonlyArray<DomainAction>,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  const domain = yield* asked(
    read.query.domains.findFirst({
      where: { id, customerId: given(customerId) },
      columns: { authCode: false, customerId: false, orderId: false },
      with: { customer: ofPayer, order: ofOrder },
    }),
  );
  const { customer, due, money } = payerFrom(domain.customer, yield* Taxes.now);
  const own: DomainView = {
    ...Struct.pick(domain, [
      "id",
      "name",
      "status",
      "expiresOn",
      "nextDue",
      "autoRenew",
      "years",
      "kind",
      "order",
      "registeredOn",
      "registrant",
      "nameservers",
      "idProtection",
    ]),
    postal: addressLines(domain.registrant.address),
    recurring: due(domain.recurringAmount, yield* taxed),
    actions: Predicate.isNull(domain.registrar) ? [] : Array.filter(actions, (action) => isPossible(action, domain)),
  };
  return { own, domain, customer, first: money(domain.firstAmount) };
});

/** A domain of the account as its customer sees it. */
export const view = Effect.fn("Domains.view")(function* (id: DomainId) {
  const { customer } = yield* Account;
  return (yield* details(id, forCustomers.literals, customer.id)).own;
});

/** A domain as staff see it. */
export const staffView = Effect.fn("Domains.staffView")(function* (id: DomainId) {
  const { own, domain, customer, first } = yield* details(id, DomainAction.literals);
  return {
    ...own,
    ...Struct.pick(domain, ["registrar", "syncedAt", "notes"]),
    customer,
    first,
    agreed: domain.recurringAmount,
  } satisfies StaffDomainView;
});
