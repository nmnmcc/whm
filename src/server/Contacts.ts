/** Who else gets into an account besides its owner, or gets copies of its mails. */
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Equal, Order, Predicate, Struct } from "effect";

import { includesAll } from "#domain/Access";
import {
  type ContactDetails,
  type ContactInput,
  contactName,
  type ContactView,
  type Invitation,
  type Members,
} from "#domain/Accounts";
import type { CalendarDate } from "#domain/CalendarDate";
import { allRights, isCopied, isOver, isWithin, type Rights } from "#domain/ContactRights";
import type { ContactId } from "#domain/Ids";
import { includes } from "#domain/Permission";
import {
  type ContactMailKind,
  type ContactPermission,
  type ContactState,
  isOpenDomain,
  isOpenService,
} from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Actor, contactId } from "./Actor.ts";
import * as Credentials from "./Credentials.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { isTwoStep, requireProvenActor } from "./Logins.ts";
import { Account, asked, auditAccount, first, known, Office } from "./Operation.ts";
import { verifyArea } from "./Places.ts";
import * as Support from "./Support.ts";
import * as Users from "./Users.ts";

const { contacts, domains, services } = tables;

type Contact = typeof contacts.$inferSelect;

/** A contact of the account. */
export const contactOf = Effect.fnUntraced(function* (id: ContactId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* asked(read.query.contacts.findFirst({ where: { id, customerId: customer.id } }));
});

/** The contact as whom somebody acts, unless they are the owner or staff. */
const acting = Effect.gen(function* () {
  const id = contactId(yield* Actor);
  return Predicate.isNull(id) ? null : yield* contactOf(id);
});

/** With which permission somebody reads on the pages what the mails of a kind say. */
const readWith: Readonly<Record<ContactMailKind, ContactPermission>> = {
  general: "profile",
  invoice: "billing",
  product: "services",
  domain: "domains",
  support: "support",
  network: "services",
};

type Given = Pick<ContactInput, "copies" | "rights">;

const mayDo = (own: Contact | null, given: Rights | null): boolean =>
  own === null || includesAll(own.rights?.permissions ?? [], given?.permissions ?? []);

/** Goes on only if whoever acts may do in the account what a contact may, and read what the contact gets copies of. */
const requireOwn = Effect.fnUntraced(function* ({ copies, rights }: Given) {
  const own = yield* acting;
  if (Predicate.isNull(own)) return undefined;
  if (!mayDo(own, rights)) return yield* refuse("permission_not_yours");
  const permissions = own.rights?.permissions ?? [];
  const isRead = (kind: ContactMailKind) => includes(permissions, "mails") || includes(permissions, readWith[kind]);
  return Array.every(copies, isRead) ? undefined : yield* refuse("copies_not_yours");
});

/** Goes on only if a contact with these rights can get copies of such mails. */
const requireCopied = ({ copies, rights }: Given) =>
  Array.every(copies, isCopied(rights)) ? Effect.void : refuse("copies_beyond_website");

/**
 * What stands on invoices customers do not change by way of a contact either, if
 * only staff may change it in the account.
 */
const requireUnlocked = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const { _tag } = yield* Actor;
  const isLocked = _tag === "User" && Array.some(Accounts.lockedOf(customer, settings), (field) => field !== "phone");
  return isLocked ? yield* refuse("profile_locked") : undefined;
});

/** A contact who may do and read no more than whoever acts. */
const managed = Effect.fnUntraced(function* (id: ContactId) {
  const contact = yield* contactOf(id);
  yield* requireOwn(contact);
  return contact;
});

/** The domains that the account has and had, by themselves or for a service, those that go on first. */
const websites = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const ofServices = yield* read
    .select({ name: services.domain, status: services.status })
    .from(services)
    .where(eq(services.customerId, customer.id));
  const ofDomains = yield* read
    .select({ name: domains.name, status: domains.status })
    .from(domains)
    .where(eq(domains.customerId, customer.id));
  const all = [
    ...Array.flatMap(ofServices, ({ name, status }) =>
      name === null ? [] : [{ name, goesOn: isOpenService(status) }],
    ),
    ...Array.map(ofDomains, ({ name, status }) => ({ name, goesOn: isOpenDomain(status) })),
  ];
  const sorted = Array.sort(
    all,
    Order.combine(
      Order.mapInput(Order.Boolean, ({ goesOn }: (typeof all)[number]) => !goesOn),
      Order.mapInput(Order.String, ({ name }: (typeof all)[number]) => name),
    ),
  );
  return Array.dedupe(Array.map(sorted, Struct.get("name")));
});

/** Goes on only if whoever acts can give somebody these rights: limited no less than their own, and to a website that is there. */
const requireGrantable = Effect.fnUntraced(function* (rights: Rights) {
  yield* requireOwn({ copies: [], rights });
  const own = (yield* acting)?.rights;
  if (Predicate.isNotNullish(own) && !isWithin(own, rights)) return yield* refuse("limits_not_yours");
  return rights.website === null || Array.contains(yield* websites, rights.website)
    ? undefined
    : yield* refuse("website_unknown");
});

/** Says what a contact may do from now on, or that they get mails and nothing else. Nobody says it of themselves. */
const setRights = Effect.fnUntraced(function* (before: Contact, rights: Rights | null) {
  if (Equal.equals(before.rights, rights)) return undefined;
  yield* requireOwn(before);
  if ((yield* acting)?.id === before.id) return yield* refuse("rights_of_oneself");
  const writer = yield* Writer;
  if (rights === null) {
    yield* writer.update(contacts).set({ rights, userId: null, joinedAt: null }).where(eq(contacts.id, before.id));
    return yield* Credentials.withdrawInvitation(before.id);
  }
  yield* requireGrantable(rights);
  const copies = Array.filter(before.copies, isCopied(rights));
  yield* writer.update(contacts).set({ rights, copies }).where(eq(contacts.id, before.id));
  return Predicate.isNull(before.rights) ? yield* Credentials.inviteContact(before) : undefined;
});

/** Adds somebody, and invites them if they are to sign in. */
export const add = Effect.fn("Contacts.add")(function* (input: ContactInput) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* requireOwn(input);
  yield* requireCopied(input);
  if (Predicate.isNotNull(input.rights)) yield* requireGrantable(input.rights);
  const address = yield* verifyArea(input.address);
  const contact = yield* known(
    first(
      writer
        .insert(contacts)
        .values({ ...input, address, customerId: customer.id })
        .returning(),
    ),
  );
  yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName(input) });
  if (Predicate.isNotNull(input.rights)) yield* Credentials.inviteContact(contact);
  return contact.id;
});

/** Lets somebody in who follows the invitation. Who has only got mails until now is let in as the same contact. */
export const invite = Effect.fn("Contacts.invite")(function* ({ email, language, rights }: Invitation) {
  yield* requireProvenActor;
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const before = yield* read.query.contacts.findFirst({
    where: { customerId: customer.id, email, rights: { isNull: true } },
  });
  if (before === undefined) {
    const nobody = { name: null, company: "", phone: null, address: null, taxId: "", copies: [] };
    return yield* add({ ...nobody, email, language, rights });
  }
  yield* setRights(before, rights);
  yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName(before) });
  return before.id;
});

/** Writes down who a contact is and which mails they get. */
const describe = Effect.fnUntraced(function* (before: Contact, input: Omit<ContactInput, "rights">) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* requireOwn({ copies: input.copies, rights: before.rights });
  const address = yield* verifyArea(input.address);
  if (customer.payerId === before.id) {
    if (Predicate.isNull(address)) return yield* refuse("payer_without_address");
    if (!Equal.equals(Accounts.written(before), Accounts.written(input))) yield* requireUnlocked;
  }
  const own =
    Predicate.isNull(input.name) && Predicate.isNotNull(before.userId) ? yield* Users.introduced(before.userId) : {};
  const after = yield* known(
    first(
      writer
        .update(contacts)
        .set({ ...input, ...own, address })
        .where(eq(contacts.id, before.id))
        .returning(),
    ),
  );
  yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName(after) });
  // Whoever has not come yet needs an invitation that reaches them.
  const isWaiting = Predicate.isNotNull(after.rights) && Predicate.isNull(after.userId);
  return isWaiting && after.email !== before.email ? yield* Credentials.inviteContact(after) : undefined;
});

/** Changes who a contact is and which mails they get, and leaves what they may do. */
export const edit = Effect.fn("Contacts.edit")(function* (id: ContactId, details: ContactDetails) {
  yield* requireProvenActor;
  const before = yield* managed(id);
  yield* requireCopied({ copies: details.copies, rights: before.rights });
  yield* describe(before, details);
});

/** Changes all that there is about a contact, as staff do. */
export const editAll = Effect.fn("Contacts.editAll")(function* (id: ContactId, { rights, ...details }: ContactInput) {
  yield* requireProvenActor;
  yield* requireCopied({ copies: details.copies, rights });
  // Without rights a contact needs a name, and gets it before they lose them.
  yield* describe(yield* managed(id), details);
  yield* setRights(yield* contactOf(id), rights);
});

/** Changes what somebody may do in the account, and how far and how long they get in. */
export const editRights = Effect.fn("Contacts.editRights")(function* (id: ContactId, rights: Rights) {
  yield* requireProvenActor;
  const before = yield* managed(id);
  // Whoever only gets mails is let in by an invitation, which says so.
  if (Predicate.isNull(before.rights)) return yield* refuse("contact_not_member");
  yield* setRights(before, rights);
  return yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName(before) });
});

/** Has invoices written to a contact from now on, or to the customer again. */
export const choosePayer = Effect.fn("Contacts.choosePayer")(function* (id: ContactId | null) {
  const payer = Predicate.isNull(id) ? null : yield* contactOf(id);
  if (payer?.address === null) return yield* refuse("payer_without_address");
  yield* requireUnlocked;
  yield* Accounts.update({ payerId: id });
  return yield* auditAccount({ _tag: "PayerChanged", payer: payer?.name ?? null });
});

/** Invites a contact again who has not come yet. The link before works no more. */
export const inviteAgain = Effect.fn("Contacts.inviteAgain")(function* (id: ContactId) {
  yield* requireProvenActor;
  const contact = yield* managed(id);
  if (Predicate.isNull(contact.rights) || Predicate.isNotNull(contact.userId))
    return yield* refuse("invitation_not_open");
  yield* Credentials.inviteContact(contact);
  return yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName(contact) });
});

export const remove = Effect.fn("Contacts.remove")(function* (id: ContactId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const name = contactName(yield* managed(id));
  if (customer.payerId === id) yield* requireUnlocked;
  yield* writer.delete(contacts).where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "RecordDeleted", record: "contact", name });
});

/**
 * Makes a contact the owner, who becomes a contact in turn and can do
 * everything that a contact can. What either has asked stays theirs.
 */
export const handOver = Effect.fn("Contacts.handOver")(function* (id: ContactId) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { now } = yield* Office;
  const { customer } = yield* Account;
  const customerId = customer.id;
  const next = yield* contactOf(id);
  if (Predicate.isNull(next.userId)) return yield* refuse("contact_not_member");
  const before = yield* known(read.query.users.findFirst({ where: { id: customer.ownerId } }));
  const after = yield* known(read.query.users.findFirst({ where: { id: next.userId } }));
  yield* writer.update(contacts).set({ userId: null, joinedAt: null }).where(eq(contacts.id, id));
  yield* Accounts.update({ ownerId: after.id });
  const former = yield* known(
    first(
      writer
        .insert(contacts)
        .values({
          customerId,
          userId: before.id,
          joinedAt: now,
          ...Struct.pick(before, ["email", "language", "lastLoginAt", "name"]),
          rights: allRights,
          copies: [],
        })
        .returning({ id: contacts.id }),
    ),
  );
  yield* Support.handOver(customerId, former.id);
  yield* writer.delete(contacts).where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "OwnerChanged", owner: after.name });
  const message = { _tag: "OwnerChanged", customerId } as const;
  yield* Effect.forEach([before, after], (user) =>
    mail({ _tag: "Person", person: { _tag: "User", id: user.id } }, message),
  );
  return customer.email === before.email ? yield* Accounts.moveTo(after.email) : undefined;
});

const stateOf = (contact: Pick<Contact, "rights" | "userId">, isInvited: boolean, today: CalendarDate): ContactState =>
  Predicate.isNull(contact.rights)
    ? "copies"
    : isOver(contact.rights, today)
      ? "over"
      : Predicate.isNotNull(contact.userId)
        ? "member"
        : isInvited
          ? "invited"
          : "missed";

/** The contacts of the account in the order of their names. */
export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { now, today } = yield* Office;
  const found = yield* read.query.contacts.findMany({
    where: { customerId: customer.id },
    orderBy: { name: "asc", id: "asc" },
    columns: { customerId: false },
    with: {
      user: { columns: { totpSecret: true }, with: { passkeys: { columns: { id: true } } } },
      invitation: { columns: { expiresAt: true } },
    },
  });
  return Array.map(found, ({ invitation, user, ...contact }) => ({
    ...contact,
    state: stateOf(contact, invitation !== null && DateTime.isGreaterThan(invitation.expiresAt, now), today),
    isPayer: contact.id === customer.payerId,
    isTwoStep: Predicate.isNotNullish(user) && isTwoStep(user),
  }));
}).pipe(Effect.withSpan("Contacts.list"));

/** Who gets into the account, and to what of it somebody could be let in. */
export const members = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const own = yield* acting;
  const owner = yield* known(
    read.query.users.findFirst({
      where: { id: customer.ownerId },
      columns: { name: true, email: true, totpSecret: true, lastLoginAt: true },
      with: { passkeys: { columns: { id: true } } },
    }),
  );
  return {
    owner: { ...Struct.pick(owner, ["name", "email", "lastLoginAt"]), isTwoStep: isTwoStep(owner) },
    others: Array.flatMap(yield* list, ({ rights, ...contact }: ContactView) =>
      rights === null ? [] : [{ ...contact, rights, isChangeable: mayDo(own, rights) && own?.id !== contact.id }],
    ),
    websites: yield* websites,
  } satisfies Members;
}).pipe(Effect.withSpan("Contacts.members"));
