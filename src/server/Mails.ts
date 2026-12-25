/** What staff write to customers, and the log of everything that was sent. */
import { and, type AnyColumn, eq, inArray, isNull, or } from "drizzle-orm";
import { Array, Effect, HashSet, Option, Schema, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import { type CustomerFileId, type CustomerId, EmailLogId } from "#domain/Ids";
import { IssuedStatus } from "#domain/Invoices";
import type { Addressee } from "#domain/Job";
import { Language } from "#domain/Language";
import type { TimelineFilter } from "#domain/Logs";
import type { StaffMailEntry } from "#domain/Mail";
import {
  type Addressed,
  Audience,
  type Belongings,
  type MailAgain,
  type Mailing,
  type Meant,
  topicOf,
} from "#domain/Mailings";
import type { LogFilter } from "#domain/Matter";
import { About, isOpen, kinds, type OpenMessage } from "#domain/Message";
import type { Subscription } from "#domain/News";
import { pageOf, size } from "#domain/Page";
import { variablesOf } from "#domain/Templates";
import { find } from "#domain/Translated";
import type { NewsChoice } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import * as CustomerFiles from "./CustomerFiles.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given, searchable, since } from "./database/Search.ts";
import * as Following from "./Following.ts";
import * as Jobs from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { inLog } from "./Logs.ts";
import { subscriberOf } from "./mail/Subscribers.ts";
import { checkAll } from "./mail/Template.ts";
import * as Mergers from "./Mergers.ts";
import { admit, mayGet } from "./News.ts";
import { following } from "./Occasion.ts";
import { Account, asked, audit, Office, operation, present, withAccount } from "./Operation.ts";
import * as Postman from "./Postman.ts";
import { ofName } from "./Reference.ts";
import * as Sight from "./Sight.ts";
import { ownTemplate } from "./Templates.ts";

const { customers, domains, emailLogs, invoices, orders, projects, services } = tables;

/** Whom something goes to that staff write. */
const readersOf = Effect.fnUntraced(function* ({ audience, isMarketing }: Meant) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const isMeant = Audience.match(audience, {
    Customer: ({ id }) => eq(customers.id, id),
    Customers: ({ ids }) => inArray(customers.id, ids),
    Orders: ({ ids }) =>
      inArray(customers.id, read.select({ id: orders.customerId }).from(orders).where(inArray(orders.id, ids))),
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
    .where(and(mayGet(isMarketing, today), isMeant))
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
  const meant = yield* readersOf(mailing);
  const admitted = yield* admit(Array.map(meant, Struct.get("id")), mailing.isMarketing);
  const readers = Array.filter(meant, ({ id }) => HashSet.has(admitted, id));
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

const words = { language: true, body: true, content: true } as const;

/** The same for staff, who may send it once more. */
const viewOf = <Found extends Pick<typeof emailLogs.$inferSelect, "content">>({ content, ...found }: Found) => ({
  ...found,
  languages:
    content === null
      ? []
      : content._tag === "Custom"
        ? Array.filter(Language.literals, (each) => content.draft[each] !== undefined)
        : Language.literals,
});
const staffEntry = {
  returned: true,
  id: true,
  recipient: true,
  subject: true,
  createdAt: true,
  message: true,
  sentAt: true,
  error: true,
} as const;
const ofCustomer = { customer: ofName } as const;

/** Whether whoever reads the log may read a mail of it. One about a ticket or a project is for those who see that. */
const isReadable = Effect.map(
  Effect.all([Sight.ofTickets, Sight.ofProjects]),
  ([ofTicket, ofProject]) =>
    (kept: Readonly<Record<"projectId" | "ticketId", AnyColumn>>) => {
      const isShown = (id: AnyColumn, sight: typeof ofTicket) =>
        or(isNull(id), ...Array.map(Option.toArray(sight), (isSeen) => isSeen(id)));
      return and(isShown(kept.ticketId, ofTicket), isShown(kept.projectId, ofProject));
    },
);

/** All mails, or those about one customer, also if they could not be sent. */
export const log = Effect.fn("Mails.log")(function* (
  filter: LogFilter & Pick<TimelineFilter, "before" | "only">,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  const { before, only } = filter;
  const isMeant = yield* inLog(filter);
  const isTheirs = yield* isReadable;
  const found: ReadonlyArray<StaffMailEntry> = yield* read.query.emailLogs.findMany({
    columns: staffEntry,
    with: ofCustomer,
    where: {
      id: since(EmailLogId, before),
      customerId: given(customerId),
      ...(only === undefined ? {} : { OR: [{ error: { isNotNull: true } }, { returned: { isNotNull: true } }] }),
      RAW: (kept) => given(and(isMeant(kept, searchable.mail(kept)), isTheirs(kept))),
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(found);
});

/** One mail as the log keeps it, for those who may read it: any, or one about a customer. */
const entryOf = Effect.fnUntraced(function* (id: EmailLogId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const isTheirs = yield* isReadable;
  return yield* asked(
    read.query.emailLogs.findFirst({
      columns: { ...staffEntry, ...words, occasion: true },
      with: ofCustomer,
      where: { id, customerId: given(customerId), RAW: (kept) => given(isTheirs(kept)) },
    }),
  );
});

/** What staff read of a mail, and what led to it. */
export const logged = Effect.fn("Mails.logged")(function* (id: EmailLogId, customerId?: CustomerId) {
  const { occasion, ...found } = yield* entryOf(id, customerId);
  return { occasion, entry: viewOf(found) };
});

/** The same without what led to it. */
export const mail = Effect.fn("Mails.mail")((id: EmailLogId, customerId?: CustomerId) =>
  Effect.map(logged(id, customerId), ({ entry }) => entry),
);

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

/** A mail of the log as it would go out now, and what led to the one that went out. */
const repeated = Effect.fnUntraced(function* (customerId: CustomerId, id: EmailLogId, { language, to }: MailAgain) {
  const { content, occasion } = yield* entryOf(id, customerId);
  if (content === null || !isOpen(content)) return yield* refuse("mail_for_one_person");
  const next = { recipient: { _tag: "Chosen", customerId, to: [to], language }, message: content } as const;
  const preview = yield* Postman.preview(next);
  if (Option.isNone(preview)) return yield* refuse("mail_without_reader");
  return { ...next, occasion, preview: preview.value };
});

/** What somebody would read if a mail of the log went to them now. */
export const previewAgain = Effect.fn("Mails.previewAgain")(
  (customerId: CustomerId, id: EmailLogId, again: MailAgain) =>
    Effect.map(repeated(customerId, id, again), Struct.get("preview")),
);

/** Sends a mail of the log once more, to anybody of the account. What led to the first one has led to this one too. */
export const again = Effect.fn("Mails.again")(function* (customerId: CustomerId, id: EmailLogId, input: MailAgain) {
  const { message, occasion, preview, recipient } = yield* repeated(customerId, id, input);
  yield* withAccount(customerId)(
    Effect.gen(function* () {
      yield* Jobs.mail(recipient, message);
      yield* audit({ _tag: "MessageSent", subject: preview.subject, customers: 1 }, customerId);
    }),
  ).pipe(following(occasion));
});

/** Whom the link of a mail was made for. It follows an account that has become part of another one since. */
const holderOf = Effect.fnUntraced(function* (token: string) {
  const subscriber = Option.getOrNull(yield* subscriberOf(token));
  return subscriber?._tag === "Customer"
    ? { ...subscriber, id: yield* Mergers.remainingOf(subscriber.id) }
    : subscriber;
});
const readerOf = Effect.fnUntraced(function* (token: string) {
  return (yield* holderOf(token)) ?? (yield* refuse("link_expired"));
});

/** Ends the mails to which the link belongs that somebody has from one of them. */
export const unsubscribe = Effect.fn("Mails.unsubscribe")(function* (token: string) {
  return yield* operation(
    Effect.flatMap(readerOf(token), (reader) =>
      reader._tag === "Follower" ? Following.leave(reader.email) : withAccount(reader.id)(Accounts.chooseNews("none")),
    ),
  );
});

/** What somebody gets at the address to which the mail with their link went, if there is still such a reader. */
export const subscription = Effect.fn("Mails.subscription")(function* (token: string) {
  const { read } = yield* Database;
  const subscriber = yield* holderOf(token);
  if (subscriber === null) return null;
  const { email } = subscriber;
  if (subscriber._tag === "Follower") {
    return { _tag: "Network", email, isFollowed: yield* Following.isFollower(email) } satisfies Subscription;
  }
  const found = yield* read.query.customers.findFirst({ where: { id: subscriber.id }, columns: { marketing: true } });
  return found === undefined ? null : ({ _tag: "News", email, choice: found.marketing } satisfies Subscription);
});

/**
 * Chooses how many mails with news go to an account, with the link from one of them. Whoever reads an address that the
 * account has no more can end them, and nothing else.
 */
export const chooseNews = Effect.fn("Mails.chooseNews")(function* (token: string, choice: NewsChoice) {
  return yield* operation(
    Effect.gen(function* () {
      const reader = yield* readerOf(token);
      if (reader._tag === "Follower") return yield* new NotFound();
      return yield* withAccount(reader.id)(
        Effect.gen(function* () {
          const { customer } = yield* Account;
          if (choice !== "none" && customer.email !== reader.email) return yield* refuse("link_expired");
          return yield* Accounts.chooseNews(choice);
        }),
      );
    }),
  );
});
