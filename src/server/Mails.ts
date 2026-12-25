/** What staff write to customers, and the log of everything that was sent. */
import {
  and,
  type AnyColumn,
  desc,
  eq,
  getColumns,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { Array, type DateTime, Effect, Option, Record, Schema, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import type { CustomerFileId, CustomerId, EmailLogId, UserId } from "#domain/Ids";
import { IssuedStatus } from "#domain/Invoices";
import type { Addressee } from "#domain/Job";
import type { MailFilter, MailState, StaffMailFilter } from "#domain/Mail";
import { type Addressed, Audience, type Belongings, type Mailing, type Meant, topicOf } from "#domain/Mailings";
import { About, type Draft, kinds, type OpenMessage } from "#domain/Message";
import { pageOf, size } from "#domain/Page";
import { variablesOf } from "#domain/Templates";
import type { Email } from "#domain/Text";
import { find } from "#domain/Translated";
import { LiveServiceStatus } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { mayGet } from "./Campaigns.ts";
import * as CustomerFiles from "./CustomerFiles.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, containing, given } from "./database/Search.ts";
import * as Following from "./Following.ts";
import * as Jobs from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { inLog } from "./Logs.ts";
import { subscriberOf } from "./mail/Subscribers.ts";
import { checkAll } from "./mail/Template.ts";
import { Account, asked, audit, Office, operation, present, withAccount } from "./Operation.ts";
import { ownTemplate } from "./Templates.ts";
import { sight } from "./TicketSight.ts";

const { customers, domains, emailLogs, invoices, orders, projects, services, users } = tables;

/** Whom something goes to that staff write. */
const readersOf = Effect.fnUntraced(function* ({ audience, isMarketing }: Meant) {
  const { read } = yield* Database;
  const having = (condition: SQL) =>
    inArray(
      customers.id,
      read
        .select({ id: services.customerId })
        .from(services)
        .where(and(inArray(services.status, LiveServiceStatus.literals), condition)),
    );
  const isMeant = Audience.match(audience, {
    Customer: ({ id }) => eq(customers.id, id),
    Group: ({ id }) => eq(customers.groupId, id),
    Product: ({ id }) => having(eq(services.productId, id)),
    Server: ({ id }) => having(eq(services.serverId, id)),
    Customers: ({ ids }) => inArray(customers.id, ids),
    Orders: ({ ids }) =>
      inArray(customers.id, read.select({ id: orders.customerId }).from(orders).where(inArray(orders.id, ids))),
    Everyone: () => undefined,
    Service: ({ id }) =>
      inArray(customers.id, read.select({ id: services.customerId }).from(services).where(eq(services.id, id))),
    Domain: ({ id }) =>
      inArray(customers.id, read.select({ id: domains.customerId }).from(domains).where(eq(domains.id, id))),
    Invoice: ({ id }) =>
      inArray(
        customers.id,
        read
          .select({ id: invoices.customerId })
          .from(invoices)
          .where(and(eq(invoices.id, id), inArray(invoices.status, IssuedStatus.literals))),
      ),
    Project: ({ id }) =>
      inArray(customers.id, read.select({ id: projects.customerId }).from(projects).where(eq(projects.id, id))),
  });
  return yield* read
    .select({ id: customers.id, name: customers.name })
    .from(customers)
    .where(and(mayGet(isMarketing), isMeant))
    .orderBy(customers.id);
});

/** So many are named to whoever is about to write to them. */
const named = 3;

/** Who would get what staff write. */
export const count = Effect.fn("Mails.count")(function* (meant: Meant) {
  const readers = yield* readersOf(meant);
  return { customers: readers.length, names: Array.map(Array.take(readers, named), ({ name }) => name) };
});

const isAbout = Schema.is(About);

/** Makes sure that the people and the files chosen for a mail belong to its account. */
const belong = Effect.fnUntraced(function* (
  customerId: CustomerId,
  to: ReadonlyArray<Addressee>,
  files: ReadonlyArray<CustomerFileId>,
) {
  const { read } = yield* Database;
  const contactIds = Array.flatMap(to, (one) => (one._tag === "Contact" ? [one.id] : []));
  const contacts = Array.isReadonlyArrayEmpty(contactIds)
    ? []
    : yield* read.query.contacts.findMany({ columns: { id: true }, where: { id: { in: contactIds }, customerId } });
  const found = Array.isReadonlyArrayEmpty(files)
    ? []
    : yield* read.query.customerFiles.findMany({
        columns: { id: true },
        where: { id: { in: [...files] }, customerId },
      });
  yield* contacts.length < contactIds.length || found.length < files.length ? new NotFound() : Effect.void;
});

/** Sends what staff have written to everyone whom it is for. Answers how many that are. */
export const send = Effect.fn("Mails.send")(function* (mailing: Mailing) {
  const { audience, ...written } = mailing;
  const { settings } = yield* Office;
  const topic = topicOf(audience._tag);
  yield* checkAll(written.draft, variablesOf(topic));
  if (written.templateId !== null) yield* ownTemplate(written.templateId, topic);
  const readers = yield* readersOf(mailing);
  const one = isAbout(audience) ? audience : undefined;
  const { files = [], to } = one ?? {};
  if (one !== undefined) yield* Effect.forEach(readers, ({ id }) => belong(id, to ?? [], files), { discard: true });
  yield* Effect.forEach(
    readers,
    ({ id }) => {
      const message: OpenMessage = { _tag: "Custom", about: one ?? { _tag: "Customer", id }, ...written, files };
      return to === undefined
        ? Jobs.mailCustomer(id, message)
        : Jobs.mail({ _tag: "Chosen", customerId: id, to }, message);
    },
    { discard: true },
  );
  if (Array.isArrayNonEmpty(readers)) {
    const subject = find(written.draft, [settings.language])?.text.subject ?? "";
    yield* audit({ _tag: "MessageSent", subject, customers: readers.length }, isAbout(audience) ? readers[0].id : null);
  }
  return { customers: readers.length };
});

const content = { language: true, body: true } as const;
const staffEntry = {
  returned: true,
  id: true,
  recipient: true,
  subject: true,
  createdAt: true,
  customerId: true,
  message: true,
  sentAt: true,
  error: true,
} as const;

/** What was sent to the people of an account. */
const sentTo = (customerId: CustomerId) =>
  and(eq(emailLogs.customerId, customerId), eq(emailLogs.isOwn, true), isNotNull(emailLogs.sentAt));

/** Puts what went to whoever reads before what others got, as each gets it in their own language. */
const theirsFirst = (reader: UserId | null) =>
  sql`${emailLogs.recipient} = (select ${users.email} from ${users} where ${users.id} = ${reader}) desc nulls last, ${emailLogs.id}`;

/**
 * The mails that the people of the account got. One that several of them got is there once, as whoever reads got it, and
 * otherwise as the first of them did.
 */
export const ownLog = Effect.fn("Mails.ownLog")(function* (
  { before, kind, search }: MailFilter,
  reader: UserId | null,
) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const id = sql<EmailLogId>`(array_agg(${emailLogs.id} order by ${emailLogs.id}))[1]`;
  const pattern = containing(search ?? "");
  return pageOf(
    yield* read
      .select({
        id,
        recipients: sql<ReadonlyArray<Email>>`json_agg(${emailLogs.recipient} order by ${theirsFirst(reader)})`,
        subject: sql<string>`(array_agg(${emailLogs.subject} order by ${theirsFirst(reader)}))[1]`,
        kind: emailLogs.kind,
        createdAt: sql<DateTime.Utc>`min(${emailLogs.createdAt})`.mapWith(emailLogs.createdAt),
      })
      .from(emailLogs)
      .where(and(sentTo(customer.id), kind === undefined ? undefined : eq(emailLogs.kind, kind)))
      .groupBy(emailLogs.mailId, emailLogs.kind)
      .having(
        and(
          sql`bool_or(${or(ilike(emailLogs.subject, pattern), ilike(emailLogs.recipient, pattern))})`,
          before === undefined ? undefined : lt(id, before),
        ),
      )
      .orderBy(desc(id))
      .limit(size + 1),
  );
});

export const ownMail = Effect.fn("Mails.ownMail")(function* (id: EmailLogId, reader: UserId | null) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const mail = read.select({ id: emailLogs.mailId }).from(emailLogs).where(eq(emailLogs.id, id));
  const [first, ...others] = yield* read
    .select(Struct.pick(getColumns(emailLogs), ["id", "recipient", "subject", "kind", "createdAt", "language", "body"]))
    .from(emailLogs)
    .where(and(sentTo(customer.id), eq(emailLogs.mailId, mail)))
    .orderBy(theirsFirst(reader));
  if (first === undefined) return yield* new NotFound();
  return { ...first, recipients: Array.map([first, ...others], ({ recipient }) => recipient) };
});

/** What the log says of a mail in each state. */
const outcomes = {
  sent: { sentAt: { isNotNull: true }, returned: { isNull: true } },
  returned: { returned: { isNotNull: true } },
  failed: { error: { isNotNull: true } },
  withheld: { sentAt: { isNull: true }, error: { isNull: true } },
} as const satisfies Record<MailState, unknown>;

/** Whether whoever reads the log may read a mail of it. One about a ticket is for those who see the ticket. */
const isReadable = Effect.map(sight, (some) => (ticketId: AnyColumn) => {
  const isElsewhere = isNull(ticketId);
  return Option.match(some, { onNone: () => isElsewhere, onSome: (isSeen) => or(isElsewhere, isSeen(ticketId)) });
});

/** All mails, or those about one customer, also if they could not be sent. */
export const log = Effect.fn("Mails.log")(function* (filter: StaffMailFilter, customerId?: CustomerId) {
  const { read } = yield* Database;
  const { before, search, state } = filter;
  const isMeant = yield* inLog(filter);
  const isTheirs = yield* isReadable;
  const like = { ilike: containing(search ?? "") };
  return pageOf(
    yield* read.query.emailLogs.findMany({
      columns: staffEntry,
      where: {
        id: after(before),
        customerId: given(customerId),
        ...(search === undefined || search === "" ? {} : { OR: [{ subject: like }, { recipient: like }] }),
        ...(state === undefined ? {} : outcomes[state]),
        RAW: (kept) => given(and(isMeant(kept), isTheirs(kept.ticketId))),
      },
      orderBy: { id: "desc" },
      limit: size + 1,
    }),
  );
});

/** Any mail, or one about a customer. */
export const mail = Effect.fn("Mails.mail")(function* (id: EmailLogId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const isTheirs = yield* isReadable;
  return yield* asked(
    read.query.emailLogs.findFirst({
      columns: { ...staffEntry, ...content },
      where: { id, customerId: given(customerId), RAW: ({ ticketId }) => given(isTheirs(ticketId)) },
    }),
  );
});

/** Whom of an account a mail about something can go to, and what of it can go along. */
export const belongings = Effect.fn("Mails.belongings")(function* (about: About) {
  const { read } = yield* Database;
  const [reader] = yield* readersOf({ audience: about, isMarketing: false });
  if (reader === undefined) return yield* new NotFound();
  const { contacts, ...stored } = yield* asked(
    read.query.customers.findFirst({ where: { id: reader.id }, with: { contacts: { orderBy: { id: "asc" } } } }),
  );
  const customer = yield* present(stored);
  const kind = kinds[about._tag];
  return {
    people: [
      { addressee: { _tag: "Owner" }, name: customer.name, email: customer.email, isUsual: true },
      ...Array.map(contacts, (contact): Addressed => ({
        addressee: { _tag: "Contact", id: contact.id },
        name: contact.name,
        email: contact.email,
        isUsual: Array.contains(contact.copies, kind),
      })),
    ],
    files: yield* CustomerFiles.list(customer.id),
  } satisfies Belongings;
});

/** Sends a mail of the log once more to the address that it went to, in the language that it was written in. */
export const again = Effect.fn("Mails.again")(function* (customerId: CustomerId, id: EmailLogId, draft: Draft) {
  const { language, recipient } = yield* mail(id, customerId);
  const drafts = Record.singleton(language, draft);
  yield* checkAll(drafts, variablesOf("Customer"));
  yield* withAccount(customerId)(
    Effect.gen(function* () {
      yield* Jobs.mail(
        { _tag: "Addresses", customerId, to: [recipient] },
        {
          _tag: "Custom",
          about: { _tag: "Customer", id: customerId },
          draft: drafts,
          templateId: null,
          isMarketing: false,
        },
      );
      yield* audit({ _tag: "MessageSent", subject: draft.subject, customers: 1 }, customerId);
    }),
  );
});

/** Ends the mails to which the link belongs that somebody has from one of them. */
export const unsubscribe = Effect.fn("Mails.unsubscribe")(function* (token: string) {
  const subscriber = yield* subscriberOf(token);
  if (Option.isNone(subscriber)) return yield* refuse("link_expired");
  return yield* operation(
    subscriber.value._tag === "Follower"
      ? Following.leave(subscriber.value.email)
      : withAccount(subscriber.value.id)(Accounts.chooseNews(false)),
  );
});
