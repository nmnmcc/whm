/** The records of domains. The registrars are spoken to by jobs. */
import { and, eq, ne, type SQL } from "drizzle-orm";
import { Array, BigDecimal, Effect, Function, Option, Predicate, Schema, String, Struct } from "effect";

import { DomainAction } from "#domain/Activity";
import * as CalendarDate from "#domain/CalendarDate";
import {
  type DomainEdit,
  type DomainFilter,
  type DomainView,
  type StaffDomainEntry,
  type StaffDomainFilter,
  type StaffDomainView,
  TogetherAction,
} from "#domain/Domains";
import { LateStage } from "#domain/Extensions";
import type { CustomerId, DomainId } from "#domain/Ids";
import type { ExpiryMessage } from "#domain/Message";
import { Ability, type RegistrarName } from "#domain/Modules";
import { pageOf, size } from "#domain/Page";
import { filledWith } from "#domain/RegistryFields";
import type { Settings } from "#domain/Settings";
import { type HostName, isInternational } from "#domain/Text";
import { HandWork } from "#domain/Todos";
import {
  type DomainExtra,
  isComingDomain,
  isLiveDomain,
  LiveDomainStatus,
  RunningServiceStatus,
} from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import * as DomainWork from "./DomainWork.ts";
import * as Invoices from "./Invoices.ts";
import { mail, mailCustomer, registrar } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Newcomers from "./Newcomers.ts";
import { Account, accountWording, asked, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import { linesOf, verifyRegistrant } from "./Places.ts";
import { plannedView, withPlanned } from "./PlannedPrices.ts";
import { abilitiesOf } from "./plugins/Registry.ts";
import type * as Pricing from "./Pricing.ts";
import * as Reach from "./Reach.ts";
import { ofOrder, ofPayer, payerFrom } from "./Reference.ts";
import * as RegistryFields from "./RegistryFields.ts";
import * as Taxes from "./Taxes.ts";

/** What a domain has beside its name. Those that have ended are left out. */
export type Extra = typeof tables.domainExtras.$inferSelect;
export type Domain = typeof tables.domains.$inferSelect & { readonly extras: ReadonlyArray<Extra> };

export const withExtras = { extras: { where: { status: { ne: "ended" } }, orderBy: { id: "asc" } } } as const;

const find = (id: DomainId, among: (domain: typeof tables.domains) => SQL | undefined) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { customer } = yield* Account;
    return yield* read.query.domains.findFirst({
      where: { id, customerId: customer.id, RAW: (domain) => given(among(domain)) },
      with: withExtras,
    });
  });

/** A domain of the account that whoever acts names, if they get to it. */
export const domainOf = (id: DomainId) => Effect.flatMap(Reach.ofDomains, (isReached) => asked(find(id, isReached)));

/** A domain of the account that another record refers to. */
export const domainFrom = (id: DomainId) => known(find(id, Function.constUndefined));

/** A domain as the log refers to it. */
export const reference = ({ id, name }: Pick<Domain, "id" | "name">) => ({ domainId: id, domain: name });

export type Values = Partial<typeof tables.domains.$inferInsert>;

export const update = (id: DomainId, values: Values) =>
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
  yield* DomainWork.finish(
    id,
    Array.filter(HandWork.literals, (work) => !isInState(work, domain)),
  );
});

/** Whether a domain has something beside its name that is paid for. */
export const has = (
  { extras }: { readonly extras: ReadonlyArray<Pick<Extra, "extra" | "status">> },
  wanted: DomainExtra,
) => Array.some(extras, ({ extra, status }) => extra === wanted && status === "active");

/** A domain and whose it is, for whoever knows only its ID. */
export const subjectOf = Effect.fn("Domains.subjectOf")((id: DomainId) =>
  Database.use(({ read }) =>
    asked(read.query.domains.findFirst({ where: { id }, columns: { id: true, customerId: true } })),
  ),
);

/** Domains by their IDs, in this order, with whose they are. One that is not there, or not of the customer, is not found. */
export const subjectsOf = Effect.fn("Domains.subjectsOf")(function* (
  ids: ReadonlyArray<DomainId>,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  const isReached = yield* Reach.ofDomains;
  const found = yield* read.query.domains.findMany({
    where: { id: { in: [...ids] }, customerId: given(customerId), RAW: (domain) => given(isReached(domain)) },
    columns: { id: true, name: true, customerId: true },
  });
  return yield* Effect.forEach(ids, (id) =>
    asked(Effect.succeed(Option.getOrUndefined(Array.findFirst(found, (one) => one.id === id)))),
  );
});

/** The domains of the account that go on and use one of these name servers. */
export const ledTo = Effect.fn("Domains.ledTo")(function* (hosts: ReadonlyArray<HostName>) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.domains.findMany({
    where: { customerId: customer.id, status: { in: [...LiveDomainStatus.literals] } },
    columns: { nameservers: true },
  });
  return Array.filter(found, ({ nameservers }) =>
    Array.isReadonlyArrayNonEmpty(Array.intersection(nameservers, hosts)),
  );
});

/** Runs an effect on the locked account of the customer whose domain it is. */
export const withOwnerOf =
  (id: DomainId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(subjectOf(id), ({ customerId }) => withAccount(customerId)(effect));

/** Whether a domain is ordered whose transfer has not begun. */
const isToCome = ({ kind, status }: Pick<Domain, "kind" | "status">): boolean =>
  status === "pending" && kind === "transfer";

/** Whether a domain cannot come from its registrar yet because nobody has said the code of its transfer. */
export const lacksCode = ({
  authCode,
  tld,
  ...domain
}: Pick<Domain, "authCode" | "kind" | "status"> & { readonly tld: { readonly authCodeRequired: boolean } }): boolean =>
  isToCome(domain) && tld.authCodeRequired && Predicate.isNull(authCode);

/** What the extension of a domain says of its transfer. */
export const termsOf = ({ extension: tld }: Pick<Domain, "extension">) =>
  Database.use(({ read }) => known(read.query.tlds.findFirst({ columns: { authCodeRequired: true }, where: { tld } })));

/** Whether the transfer of a domain begins with its code, as it is paid for or accepted, or began before. */
export const isTransferDue = ({ codeAskedAt, transferFailure }: Pick<Domain, "codeAskedAt" | "transferFailure">) =>
  Predicate.isNotNull(codeAskedAt) || Predicate.isNotNull(transferFailure);

/** Whether an action makes sense for a domain as it is now. */
export const isInState = (
  action: DomainAction,
  domain: Pick<Domain, "expiresOn" | "kind" | "name" | "nextDue" | "status">,
): boolean => {
  const { kind, name, status } = domain;
  const isLive = isLiveDomain(status);
  // In redemption the registry lets nobody change anything.
  const isOpen = isLive && status !== "redemption";
  return {
    register: status === "pending" && kind === "register",
    transfer: isToCome(domain),
    renew: awaitsRenewal(domain),
    sync: isLive || status === "expired" || isComingDomain(status),
    nameservers: isOpen,
    lock: isOpen,
    unlock: isOpen,
    authCode: isOpen,
    contacts: isOpen,
    verification: isOpen,
    records: isOpen,
    forwards: isOpen,
    idProtection: isOpen,
    hosts: isOpen,
    sign: isOpen,
    unsign: isOpen,
    release: isOpen && String.endsWith(".uk")(name),
    removal: isOpen,
  }[action];
};

/** What customers do with their domains by themselves, as far as the operator lets them. */
export const forCustomers = ({ customersRelease, customersRemove }: Settings): ReadonlyArray<DomainAction> => [
  ...DomainAction.pick([
    "nameservers",
    "lock",
    "unlock",
    "authCode",
    "contacts",
    "verification",
    "records",
    "forwards",
    "hosts",
    "sign",
    "unsign",
  ]).literals,
  ...(customersRelease ? ["release" as const] : []),
  ...(customersRemove ? ["removal" as const] : []),
];

/** What can be changed of a domain without a registrar. Staff then do it by hand. */
const recorded: ReadonlyArray<DomainAction> = ["nameservers", "contacts"];

/** Records and forwards are only for domains that have them as an extra. */
export const isPaidFor = (action: DomainAction, domain: Parameters<typeof has>[0]): boolean =>
  !(action === "records" || action === "forwards") || has(domain, action);

/** What a registrar has to be able to do for an action. Nothing if all of them do it. */
const abilityFor = (action: DomainAction): Ability | null =>
  action === "sign" || action === "unsign" ? "signing" : Schema.is(Ability)(action) ? action : null;

/** Whether the registrar with a name does something at all. */
export const offeredAt = (at: RegistrarName | null) =>
  Effect.map(abilitiesOf(at), (abilities) => (action: DomainAction): boolean => {
    if (abilities === null) return Array.contains(recorded, action);
    const needed = abilityFor(action);
    return needed === null || Array.contains(abilities, needed);
  });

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

/** Whether a new domain has to wait for staff to accept its order. */
const awaitsStaff = Effect.fnUntraced(function* (id: DomainId) {
  const { read } = yield* Database;
  const waiting = yield* read.query.domains.findFirst({
    columns: { id: true },
    where: { id, tld: { acceptanceRequired: true }, order: { status: "pending" } },
  });
  return Predicate.isNotUndefined(waiting);
});

/** Has the registrar get a domain that was ordered, or asks its customer for the code without which it cannot. */
export const bring = Effect.fn("Domains.bring")(function* (id: DomainId) {
  const { now } = yield* Office;
  const { customer } = yield* Account;
  const domain = yield* domainFrom(id);
  if (!lacksCode({ ...domain, tld: yield* termsOf(domain) })) return yield* registrar(id, domain.kind);
  if (Predicate.isNotNull(domain.codeAskedAt)) return undefined;
  yield* update(id, { codeAskedAt: now });
  return yield* mailCustomer(customer.id, { _tag: "TransferCodeMissing", domainId: id });
});

/** Gives a domain the time that is paid for, and has its registrar do the same. */
export const paid = Effect.fn("Domains.paid")(function* (id: DomainId) {
  const { read } = yield* Database;
  const domain = yield* domainFrom(id);
  const lines = yield* read.query.invoiceItems.findMany({ where: { domainId: id, ...Invoices.settled } });
  const days = Invoices.advance(domain, lines);
  yield* update(id, days);
  if (domain.status === "pending" && !(yield* awaitsStaff(id)) && !(yield* Newcomers.awaitsStaff(domain.orderId))) {
    yield* bring(id);
  }
  if (awaitsRenewal({ ...domain, ...days })) yield* registrar(id, "renew");
});

/** Takes back the time that lines were to pay for. */
export const retract = Effect.fn("Domains.retract")(function* (id: DomainId, lines: ReadonlyArray<Invoices.Item>) {
  const { nextDue } = yield* domainFrom(id);
  yield* update(id, { nextDue: Invoices.resumeAt(nextDue, lines) });
});

/** Has a domain billed again from the first day of the lines that were withdrawn. */
export const rebill = ({ id, nextInvoice }: Pick<Domain, "id" | "nextInvoice">, lines: ReadonlyArray<Invoices.Item>) =>
  update(id, { nextInvoice: Invoices.resumeAt(nextInvoice, lines) });

/** The unpaid lines about a domain. */
export const unpaidLines = Effect.fn("Domains.unpaidLines")(function* (id: DomainId) {
  const { read } = yield* Database;
  return yield* read.query.invoiceItems.findMany({ where: { domainId: id, invoice: { status: "unpaid" } } });
});

/** Whether a renewal was billed by itself, or ordered by the customer. */
type Origin = "any" | "automatic";

/** The lines of invoices for renewals that are not paid yet: the domain, its extras, and the fee for being late. */
export const unpaidRenewals = Effect.fnUntraced(function* ({ id }: Pick<Domain, "id">, origin: Origin) {
  const { read } = yield* Database;
  return yield* read.query.invoiceItems.findMany({
    where: {
      ...Invoices.unpaid,
      // A renewal that the customer ordered stays when the automatic one is switched off.
      ...(origin === "automatic" ? { invoice: { ...Invoices.unpaid.invoice, orders: false } } : {}),
      OR: [
        { domainId: id, kind: { in: ["domain_renew", "domain_late"] } },
        { domainExtra: { domainId: id, status: "active" } },
      ],
    },
  });
});

/** Takes the unpaid renewals of a domain off their invoices. */
export const unbill = Effect.fnUntraced(function* (domain: Domain, origin: Origin) {
  const lines = yield* unpaidRenewals(domain, origin);
  const { messages } = yield* accountWording;
  yield* Invoices.unbill(lines, messages.invoice.notRenewed);
  yield* rebill(
    domain,
    Array.filter(lines, ({ domainId }) => domainId === domain.id),
  );
});

/** What a domain goes through once it has expired, with the fees before any discount. */
export const lateTerms = (
  { registrar: at }: Pick<Domain, "registrar">,
  { late }: Pick<Pricing.OfferedExtension, "late">,
) =>
  Effect.map(abilitiesOf(at), (abilities) =>
    Array.filter(late, ({ stage }) => stage === "grace" || abilities === null || Array.contains(abilities, "restore")),
  );

/** Adds an extra to a domain, which waits for its payment unless it is given away. */
export const addExtra = Effect.fnUntraced(function* (
  domainId: DomainId,
  { extra, recurringAmount }: Pick<Extra, "extra" | "recurringAmount">,
  status: "active" | "pending" = "pending",
) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.domainExtras)
        .values({ domainId, extra, recurringAmount, status })
        .returning({ id: tables.domainExtras.id }),
    ),
  );
  return id;
});

/** Ends all extras of a domain that is not here any more. */
export const endExtras = Effect.fnUntraced(function* (id: DomainId) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { domainExtras } = tables;
  const lines = yield* read.query.invoiceItems.findMany({
    where: { ...Invoices.unpaid, domainExtra: { domainId: id } },
  });
  const { messages } = yield* accountWording;
  yield* Invoices.unbill(lines, messages.invoice.extraEnds);
  yield* writer
    .update(domainExtras)
    .set({ status: "ended" })
    .where(and(eq(domainExtras.domainId, id), ne(domainExtras.status, "ended")));
});

/**
 * Tells everyone concerned of the expiry of a domain, and writes down that
 * they were told: registries demand it, and may ask for the proof.
 */
export const notify = Effect.fn("Domains.notify")(function* (
  { id: domainId, customerId }: Pick<Domain, "customerId" | "id">,
  message: ExpiryMessage,
  expiresOn: CalendarDate.CalendarDate,
  days: number,
) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  // What staff do not want to be sent is not written down as sent.
  if (yield* read.query.mailTemplates.findFirst({ where: { message, disabled: true } })) return;
  const mailId = yield* mail({ _tag: "Registrant", customerId, domainId }, { _tag: message, domainId });
  yield* writer.insert(tables.domainNotices).values({ domainId, mailId, message, expiresOn, days });
});

/** Records that a domain cannot be renewed here any more. Nothing more is billed for it. */
export const ended = Effect.fn("Domains.ended")(function* (
  domain: Domain,
  status: "cancelled" | "expired" | "transferred_away",
) {
  const { today } = yield* Office;
  yield* unbill(domain, "any");
  yield* endExtras(domain.id);
  yield* update(domain.id, { status, endedOn: today });
  if (status === "expired" && Predicate.isNotNull(domain.expiresOn)) {
    const days = CalendarDate.daysUntil(domain.expiresOn, today);
    yield* notify(domain, "DomainEnded", domain.expiresOn, days);
  }
});

/** Deletes the record of a domain that is not here any more. The database keeps what it needs for its books. */
export const remove = Effect.fn("Domains.remove")(function* (id: DomainId) {
  const writer = yield* Writer;
  const { name } = yield* domainOf(id);
  yield* writer.delete(tables.domains).where(eq(tables.domains.id, id));
  yield* auditAccount({ _tag: "RecordDeleted", record: "domain", name });
});

/** Turns the renewal of a domain on or off. One that is billed but not paid yet is withdrawn, unless it was ordered. */
export const setAutoRenew = Effect.fn("Domains.setAutoRenew")(function* (id: DomainId, on: boolean) {
  const domain = yield* domainOf(id);
  if (domain.autoRenew === on) return;
  yield* update(id, { autoRenew: on });
  if (!on) yield* unbill(domain, "automatic");
  yield* auditAccount({ _tag: "AutoRenewChanged", ...reference(domain), on });
});

/** Changes the record of a domain because staff want that, and nothing at its registrar. */
export const revise = Effect.fn("Domains.revise")(function* (domain: Domain, values: Values) {
  yield* update(domain.id, values);
  yield* settle(domain.id);
  yield* auditAccount({ _tag: "DomainEdited", ...reference(domain) });
});

/** How the record of a domain says from which day on it is to be paid. */
export const dueOn = (day: CalendarDate.CalendarDate) => ({ nextDue: day, nextInvoice: day });

export const edit = Effect.fn("Domains.edit")(function* (id: DomainId, input: DomainEdit) {
  const { agreed, agreedExtras: _, nextDue, premiumRenewal, ...values } = input;
  const domain = yield* domainOf(id);
  const { premium } = domain;
  yield* Predicate.isNotNull(premium) && input.years > 1 ? refuse("premium_yearly") : Effect.void;
  yield* Predicate.isNotNull(input.language) && !isInternational(domain.name) ? refuse("domain_language") : Effect.void;
  yield* revise(domain, {
    ...values,
    registrant: yield* verifyRegistrant(values.registrant),
    recurringAmount: agreed,
    ...(Predicate.isNull(premium) || premiumRenewal === undefined
      ? {}
      : {
          premium: {
            ...premium,
            renew: { ...premium.renew, amount: BigDecimal.fromNumberUnsafe(premiumRenewal) },
          },
        }),
    ...(nextDue === undefined ? {} : dueOn(nextDue)),
  });
});

/** What is lost before a day unless someone does something: it has expired, or it is not renewed. */
const endingBefore = (day: CalendarDate.CalendarDate) => ({
  OR: [
    { status: { in: [...LateStage.literals] } },
    { status: "active", autoRenew: false, expiresOn: { lt: day } } as const,
  ],
});

interface Wanted extends StaffDomainFilter {
  /** Only these, whichever part of the list they are in. */
  readonly ids?: ReadonlyArray<DomainId>;
}

const select = Effect.fnUntraced(function* ({ before, customerId, endsBefore, ids, orderId, search, status }: Wanted) {
  const { read } = yield* Database;
  const isReached = yield* Reach.ofDomains;
  return yield* read.query.domains.findMany({
    where: {
      id: ids === undefined ? after(before) : { in: [...ids] },
      customerId: given(customerId),
      orderId: given(orderId),
      status: given(status),
      ...(endsBefore === undefined ? {} : endingBefore(endsBefore)),
      RAW: (domain) => given(and(isReached(domain), matching(search, searchable.domain(domain)))),
    },
    columns: {
      id: true,
      name: true,
      kind: true,
      status: true,
      expiresOn: true,
      nextDue: true,
      autoRenew: true,
      years: true,
      recurringAmount: true,
      registrar: true,
      gateway: true,
    },
    with: { customer: ofPayer },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

type Found = Effect.Success<ReturnType<typeof select>>[number];

/** Domains are taxed all or none. */
const taxed = Effect.map(Office, ({ settings }) => ({ taxable: settings.taxDomains }));

/** Entries of the list, with what whoever may do these actions can have done with each together with other domains. */
const entriesOf = Effect.fnUntraced(function* (found: ReadonlyArray<Found>, allowed: ReadonlyArray<DomainAction>) {
  const taxation = yield* Taxes.now;
  const what = yield* taxed;
  return yield* Effect.forEach(found, ({ recurringAmount, customer: payer, kind, ...domain }) =>
    Effect.map(offeredAt(domain.registrar), (isOffered): StaffDomainEntry => {
      const { customer, due } = payerFrom(payer, taxation);
      const together = Array.filter(
        TogetherAction.literals,
        (action) => Array.contains(allowed, action) && isOffered(action) && isInState(action, { ...domain, kind }),
      );
      return { ...domain, recurring: due(recurringAmount, what), customer, together };
    }),
  );
});

/** The domains that match, the newest first. */
export const staffList = Effect.fn("Domains.staffList")(function* (filter: StaffDomainFilter) {
  return pageOf(yield* entriesOf(yield* select(filter), DomainAction.literals));
});

/** Some domains as staff see them, not more than fit into a part of a list. */
export const staffThose = Effect.fn("Domains.staffThose")(function* (ids: ReadonlyArray<DomainId>) {
  return Array.isReadonlyArrayEmpty(ids) ? [] : yield* entriesOf(yield* select({ ids }), DomainAction.literals);
});

const ownEntries = Effect.fnUntraced(function* (wanted: Wanted) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const entries = yield* entriesOf(yield* select({ ...wanted, customerId: customer.id }), forCustomers(settings));
  return Array.map(entries, Struct.omit(["customer", "registrar", "gateway"]));
});

/** The domains of the account, the newest first. */
export const list = (filter: DomainFilter) => Effect.map(ownEntries(filter), pageOf);

/** Some domains of the account, not more than fit into a part of a list. */
export const those = Effect.fn("Domains.those")(function* (ids: ReadonlyArray<DomainId>) {
  return Array.isReadonlyArrayEmpty(ids) ? [] : yield* ownEntries({ ids });
});

const details = Effect.fnUntraced(function* (
  id: DomainId,
  actions: ReadonlyArray<DomainAction>,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  const domain = yield* asked(
    read.query.domains.findFirst({
      where: { id, customerId: given(customerId) },
      columns: { customerId: false, orderId: false },
      with: {
        tld: { columns: { authCodeRequired: true } },
        ...withExtras,
        ...withPlanned,
        customer: ofPayer,
        order: ofOrder,
        notices: {
          columns: { domainId: false, mailId: false },
          with: {
            mails: { columns: { recipient: true, sentAt: true, error: true, returned: true }, orderBy: { id: "asc" } },
          },
          orderBy: { id: "desc" },
        },
      },
    }),
  );
  const { customer, due, money } = payerFrom(domain.customer, yield* Taxes.now);
  const what = yield* taxed;
  const hosting = yield* read.query.services.findFirst({
    where: {
      customerId: customer.id,
      domain: domain.name,
      status: { in: [...RunningServiceStatus.literals] },
      server: true,
    },
    columns: {},
    with: { server: { columns: { nameservers: true } } },
    orderBy: { id: "desc" },
  });
  const { settings } = yield* Office;
  const isOffered = yield* offeredAt(domain.registrar);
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
    ]),
    hostNameservers: Array.match(hosting?.server?.nameservers ?? [], {
      onEmpty: () => settings.nameservers,
      onNonEmpty: (nameservers) => nameservers,
    }),
    registryFields: filledWith(yield* RegistryFields.askedAt(domain), domain.registryValues),
    extras: Array.map(domain.extras, ({ endsOn, extra, recurringAmount, status }) => ({
      extra,
      status,
      yearly: due(recurringAmount, what),
      endsOn,
    })),
    isPremium: Predicate.isNotNull(domain.premium),
    postal: linesOf(domain.registrant.address),
    recurring: due(domain.recurringAmount, what),
    planned: plannedView(domain.planned, (agreed) => due(agreed, what)),
    actions: Array.filter(
      actions,
      (action) => isOffered(action) && isInState(action, domain) && isPaidFor(action, domain),
    ),
    transfer: isToCome(domain)
      ? {
          needsCode: domain.tld.authCodeRequired,
          lacksCode: lacksCode(domain),
          isDue: isTransferDue(domain),
          failure: domain.transferFailure,
        }
      : null,
  };
  return { own, domain, customer, first: money(domain.firstAmount) };
});

/** A domain of the account as its customer sees it. */
export const view = Effect.fn("Domains.view")(function* (id: DomainId) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return (yield* details(id, forCustomers(settings), customer.id)).own;
});

/** A domain as staff see it. */
export const staffView = Effect.fn("Domains.staffView")(function* (id: DomainId) {
  const { own, domain, customer, first: begun } = yield* details(id, DomainAction.literals);
  return {
    ...own,
    ...Struct.pick(domain, ["registrar", "syncedAt", "gateway", "notes", "notices", "language"]),
    customer,
    first: begun,
    agreed: domain.recurringAmount,
    agreedExtras: Array.map(domain.extras, ({ extra, recurringAmount }) => ({ extra, agreed: recurringAmount })),
    premium: Predicate.isNull(domain.premium)
      ? null
      : {
          renewal: BigDecimal.toNumberUnsafe(domain.premium.renew.amount),
          currency: domain.premium.renew.currency,
        },
  } satisfies StaffDomainView;
});
