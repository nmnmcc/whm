/** Who gets a message, and how they read. */
import { Array, Effect, Option, Predicate } from "effect";

import type { CustomerId, QuoteId } from "#domain/Ids";
import { Recipient } from "#domain/Job";
import { kinds, type Message } from "#domain/Message";
import { Person } from "#domain/Person";
import type { Email } from "#domain/Text";

import { Database } from "../database/Database.ts";
import type * as tables from "../database/schema/index.ts";
import { asked, Office } from "../Operation.ts";
import type { Reads } from "../Wording.ts";
import type { Ticket } from "./Subjects.ts";

export interface Reader {
  readonly address: Email;
  /** Is missing if nobody has told it. */
  readonly name: string | null;
  readonly reads: Reads;
  /** The account that they belong to. */
  readonly customerId: CustomerId | null;
}

type Customer = typeof tables.customers.$inferSelect;
type Contact = typeof tables.contacts.$inferSelect;

const customerReads = ({ address, language, timeZone }: Customer): Reads => ({
  language,
  region: address?.country ?? null,
  timeZone,
});

const ownerOf = (customer: Customer): Reader => ({
  address: customer.email,
  name: customer.name,
  reads: customerReads(customer),
  customerId: customer.id,
});

/** Contacts have a language of their own, and live where the customer does. */
const contactOf = ({ email, name, language, customerId }: Contact, customer: Customer): Reader => ({
  address: email,
  name,
  reads: { ...customerReads(customer), language },
  customerId,
});

const nobody: ReadonlyArray<Reader> = [];

/** The customer, and the contacts who get copies of such messages. News and offers are only for those who want them. */
const ofCustomer = Effect.fnUntraced(function* (id: CustomerId, message: Message) {
  const { read } = yield* Database;
  const { contacts, ...customer } = yield* asked(
    read.query.customers.findFirst({ where: { id }, with: { contacts: { orderBy: { id: "asc" } } } }),
  );
  if (message._tag === "Custom" && message.isMarketing) {
    return customer.marketing && customer.status !== "closed" ? [ownerOf(customer)] : nobody;
  }
  const copied = Array.filter(contacts, ({ copies }) => Array.some(copies, (kind) => kind === kinds[message._tag]));
  return [ownerOf(customer), ...Array.map(copied, (contact) => contactOf(contact, customer))];
});

/** One person alone, unless they cannot sign in any more. */
const ofPerson = Person.match({
  Admin: Effect.fnUntraced(function* ({ id }) {
    const { read } = yield* Database;
    const { settings } = yield* Office;
    const { email, name, language, timeZone } = yield* asked(
      read.query.admins.findFirst({ where: { id, disabled: false } }),
    );
    return [
      { address: email, name, reads: { language, region: settings.companyCountry, timeZone }, customerId: null },
    ] satisfies ReadonlyArray<Reader>;
  }),
  Customer: Effect.fnUntraced(function* ({ id }) {
    const { read } = yield* Database;
    return [ownerOf(yield* asked(read.query.customers.findFirst({ where: { id, status: { ne: "closed" } } })))];
  }),
  Contact: Effect.fnUntraced(function* ({ id }) {
    const { read } = yield* Database;
    const { customer, ...contact } = yield* asked(
      read.query.contacts.findFirst({
        where: { id, canSignIn: true, customer: { status: { ne: "closed" } } },
        with: { customer: true },
      }),
    );
    return [contactOf(contact, customer)];
  }),
});

/** Whoever is behind some addresses. Those that nobody signs in with are written to as the ticket or the account reads. */
const ofAddresses = Effect.fnUntraced(function* (
  to: ReadonlyArray<Email>,
  customerId: CustomerId | null,
  ticket: Ticket | undefined,
) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const address = { in: [...to] };
  const owners = yield* read.query.customers.findMany({ where: { email: address } });
  const contacts = yield* read.query.contacts.findMany({ where: { email: address }, with: { customer: true } });
  const account = Predicate.isNull(customerId)
    ? undefined
    : yield* read.query.customers.findFirst({ where: { id: customerId } });
  const known = [
    ...Array.map(owners, ownerOf),
    ...Array.map(contacts, ({ customer, ...contact }) => contactOf(contact, customer)),
  ];
  const reads: Reads =
    account === undefined
      ? { language: ticket?.language ?? settings.language, region: null, timeZone: null }
      : customerReads(account);
  const guest = ticket?.guest;
  return Array.map(to, (one) =>
    Option.getOrElse(
      Array.findFirst(known, (reader) => reader.address === one),
      (): Reader => ({ address: one, name: guest?.email === one ? guest.name : null, reads, customerId: null }),
    ),
  );
});

/** Whoever a quote is for, as long as they have no account. */
const ofProspect = Effect.fnUntraced(function* (id: QuoteId) {
  const { read } = yield* Database;
  const { prospect } = yield* asked(read.query.quotes.findFirst({ where: { id }, columns: { prospect: true } }));
  if (Predicate.isNull(prospect)) return nobody;
  const { address, email, language, name } = prospect;
  return [
    { address: email, name, reads: { language, region: address?.country ?? null, timeZone: null }, customerId: null },
  ] satisfies ReadonlyArray<Reader>;
});

/** The staff of a department, or else everyone on the staff. */
const ofStaff = (ticket: Ticket | undefined) =>
  Effect.map(Office, ({ settings }) => {
    const address = ticket?.department.email ?? settings.companyEmail;
    const reads = { language: settings.language, region: settings.companyCountry, timeZone: null };
    return address === null ? nobody : [{ address, name: null, reads, customerId: null }];
  });

/** Those who get a message, each of them once. */
export const readersOf = Effect.fn("Mail.readersOf")(function* (
  recipient: Recipient,
  message: Message,
  ticket: Ticket | undefined,
) {
  // Whoever has such a link gets into the account, so a copy would be a way in for somebody else.
  if ("link" in message && recipient._tag !== "Person") {
    return yield* Effect.die(`${message._tag} is for one person alone.`);
  }
  const readers: ReadonlyArray<Reader> = yield* Recipient.match(recipient, {
    Customer: ({ id }) => ofCustomer(id, message),
    Person: ({ person }) => ofPerson(person),
    Addresses: ({ customerId, to }) => ofAddresses(to, customerId, ticket),
    Prospect: ({ quoteId }) => ofProspect(quoteId),
    Staff: () => ofStaff(ticket),
  });
  return Array.dedupeWith(readers, (one, other) => one.address === other.address);
});
