/** Who else gets into an account besides its owner, or gets copies of its mails. */
import { eq } from "drizzle-orm";
import { Array, Effect, Equal, Option, Order, Predicate, Struct } from "effect";

import {
  chosenKinds,
  type ContactDetails,
  type ContactInput,
  contactName,
  type Invitation,
  kindsOfAccount,
  type MailChoice,
  type Members,
  type Recipients,
} from "#domain/Accounts";
import type { CalendarDate } from "#domain/CalendarDate";
import {
  beyond,
  completed,
  currentOf,
  isCopied,
  isOver,
  openOf,
  type Rights,
  type Standing,
  standingAt,
} from "#domain/ContactRights";
import type { ContactId } from "#domain/Ids";
import { includes } from "#domain/Permission";
import { AccountMailKind, ContactPermission, type ContactState, isOpenDomain, isOpenService } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Actor, seenAs } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Invitations from "./Invitations.ts";
import { refuse } from "./Ledger.ts";
import { isTwoStep, requireProvenActor } from "./Logins.ts";
import { Account, asked, auditAccount, first, known, Office } from "./Operation.ts";
import * as Payer from "./Payer.ts";
import { verifyArea } from "./Places.ts";
import * as Users from "./Users.ts";

const { contacts, domains, handovers, services } = tables;

type Contact = typeof contacts.$inferSelect;

/** A contact of the account. */
export const contactOf = Effect.fnUntraced(function* (id: ContactId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* asked(read.query.contacts.findFirst({ where: { id, customerId: customer.id } }));
});

/** What somebody can give others: all of it as the owner or staff, and as a member what they have for good. */
const heldBy = (own: Pick<Contact, "rights"> | null): ReadonlyArray<ContactPermission> =>
  own === null ? ContactPermission.literals : (own.rights?.permissions ?? []);

/** The contact as whom somebody is in the account, unless it is as its owner or staff decide about it. */
export const acting = Effect.gen(function* () {
  const id = seenAs(yield* Actor);
  return Predicate.isNull(id) ? null : yield* contactOf(id);
});

/**
 * Goes on only if whoever acts may do in the account what a contact may, reads what the contact gets copies of, and is
 * limited no more.
 */
const requireOwn = Effect.fnUntraced(function* (given: Standing) {
  return yield* Option.match(beyond(yield* acting, given), { onNone: () => Effect.void, onSome: refuse });
});

/** Goes on only if a contact with these rights can get copies of such mails. */
const requireCopied = ({ copies, rights }: Standing) =>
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

/** A contact who may do and read no more than whoever acts, and for no longer. */
export const managed = Effect.fnUntraced(function* (id: ContactId) {
  const { now } = yield* Office;
  const contact = yield* contactOf(id);
  yield* requireOwn(standingAt(contact, now));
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
  return rights.website === null || Array.contains(yield* websites, rights.website)
    ? undefined
    : yield* refuse("website_unknown");
});

/** Says what a contact may do from now on, or that they get mails and nothing else. Nobody says it of themselves. */
const setRights = Effect.fnUntraced(function* (before: Contact, rights: Rights | null) {
  if (Equal.equals(before.rights, rights)) return undefined;
  yield* requireOwn(standingAt(before, (yield* Office).now));
  if ((yield* acting)?.id === before.id) return yield* refuse("rights_of_oneself");
  const writer = yield* Writer;
  // Whoever says it says all of it: what was let for a while ends, and what was asked for is answered.
  const anew = { rights, grants: [], request: null };
  if (rights === null) {
    yield* writer
      .update(contacts)
      .set({ ...anew, userId: null, joinedAt: null })
      .where(eq(contacts.id, before.id));
    // Whoever is no member any more does not get the whole account either.
    yield* writer.delete(handovers).where(eq(handovers.contactId, before.id));
    return yield* Invitations.withdraw(before.id);
  }
  yield* requireGrantable(rights);
  const copies = Array.filter(before.copies, isCopied(rights));
  yield* writer
    .update(contacts)
    .set({ ...anew, copies })
    .where(eq(contacts.id, before.id));
  return Predicate.isNull(before.rights) ? yield* Invitations.send(before) : undefined;
});

/** What a member may do with these permissions besides, if whoever acts can let them. Nobody lets themselves do more. */
export const extended = Effect.fnUntraced(function* (
  { id, rights: before }: Pick<Contact, "id" | "rights">,
  permissions: ReadonlyArray<ContactPermission>,
) {
  if (Predicate.isNull(before)) return yield* refuse("contact_not_member");
  if ((yield* acting)?.id === id) return yield* refuse("rights_of_oneself");
  const rights = { ...before, permissions: completed([...before.permissions, ...permissions]) };
  yield* requireGrantable(rights);
  return rights;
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
  if (Predicate.isNotNull(input.rights)) yield* Invitations.send(contact);
  return contact.id;
});

/** Adds somebody who gets mails and no more, or to whom invoices are written. */
export const addOwn = Effect.fn("Contacts.addOwn")(function* ({ isPayer, ...details }: ContactDetails) {
  const id = yield* add({ ...details, rights: null });
  yield* setPayer(id, isPayer);
  return id;
});

/** What a contact has of whom nothing but an address is known. */
export const unknown = { name: null, company: "", phone: null, address: null, taxId: "", copies: [] };

/** Lets somebody in who follows the invitation. Who has only got mails until now is let in as the same contact. */
export const invite = Effect.fn("Contacts.invite")(function* ({ email, language, rights }: Invitation) {
  yield* requireProvenActor;
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const before = yield* read.query.contacts.findFirst({
    where: { customerId: customer.id, email, rights: { isNull: true } },
  });
  if (before === undefined) {
    return yield* add({ ...unknown, email, language, rights });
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
  return isWaiting && after.email !== before.email ? yield* Invitations.send(after) : undefined;
});

/** Changes who a contact is and which mails they get, and leaves what they may do. */
export const edit = Effect.fn("Contacts.edit")(function* (id: ContactId, { isPayer, ...details }: ContactDetails) {
  yield* requireProvenActor;
  const before = yield* managed(id);
  yield* requireCopied({ copies: details.copies, rights: before.rights });
  yield* describe(before, details);
  yield* setPayer(id, isPayer);
});

/** Has a contact get copies of the mails of a kind, or no more of them. */
export const chooseCopies = Effect.fn("Contacts.chooseCopies")(function* (id: ContactId, choice: MailChoice) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const { rights, ...before } = yield* managed(id);
  const copies = chosenKinds(before.copies, choice);
  yield* requireOwn({ copies, rights });
  yield* requireCopied({ copies, rights });
  yield* writer.update(contacts).set({ copies }).where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName(before) });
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

/** The same as a part of what is said of a contact. It is for those who may change what the account says of its customer. */
const setPayer = Effect.fnUntraced(function* (id: ContactId, isPayer: boolean) {
  const { customer } = yield* Account;
  if ((customer.payerId === id) === isPayer) return undefined;
  const own = yield* acting;
  if (Predicate.isNotNull(own) && !includes(own.rights?.permissions ?? [], "profile"))
    return yield* refuse("permission_not_yours");
  return yield* choosePayer(isPayer ? id : null);
});

/** Invites a contact again who has not come yet. The link before works no more. */
export const inviteAgain = Effect.fn("Contacts.inviteAgain")(function* (id: ContactId) {
  yield* requireProvenActor;
  const contact = yield* managed(id);
  if (Predicate.isNull(contact.rights) || Predicate.isNotNull(contact.userId))
    return yield* refuse("invitation_not_open");
  yield* Invitations.send(contact);
  return yield* auditAccount({ _tag: "RecordSaved", record: "contact", name: contactName(contact) });
});

export const remove = Effect.fn("Contacts.remove")(function* (id: ContactId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const name = contactName(yield* managed(id));
  if (customer.payerId === id) yield* requireUnlocked;
  yield* Payer.release(id);
  yield* writer.delete(contacts).where(eq(contacts.id, id));
  yield* auditAccount({ _tag: "RecordDeleted", record: "contact", name });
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
      invitation: { columns: { expiresAt: true, inviterId: true } },
    },
  });
  const standsFor = Invitations.standing({ ownerId: customer.ownerId, members: found, now, today });
  return Array.map(found, ({ invitation, user, ...contact }) => ({
    ...contact,
    state: stateOf(contact, invitation !== null && standsFor(invitation, contact), today),
    isPayer: contact.id === customer.payerId,
    isTwoStep: Predicate.isNotNullish(user) && isTwoStep(user),
  }));
}).pipe(Effect.withSpan("Contacts.list"));

/** Who gets which mails of the account. Whoever is not let in any more gets none. */
export const recipients = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { now, settings } = yield* Office;
  const own = yield* acting;
  const all = yield* list;
  const current = Array.filter(all, ({ state }) => state !== "over");
  const reading = (wanted: ReadonlyArray<AccountMailKind>) =>
    settings.chooseMails ? kindsOfAccount(wanted, current) : AccountMailKind.literals;
  return {
    account: {
      ...Struct.pick(customer, ["name", "email"]),
      copies: reading(customer.mailKinds),
      kept: reading([]),
    },
    contacts: Array.map(all, (contact) => ({
      ...contact,
      isChangeable: Option.isNone(beyond(own, standingAt(contact, now))),
    })),
    held: heldBy(own),
  } satisfies Recipients;
}).pipe(Effect.withSpan("Contacts.recipients"));

/** Who gets into the account, and to what of it somebody could be let in. */
export const members = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { now } = yield* Office;
  const own = yield* acting;
  const owner = yield* known(
    read.query.users.findFirst({
      where: { id: customer.ownerId },
      columns: { name: true, email: true, totpSecret: true, lastLoginAt: true },
      with: { passkeys: { columns: { id: true } } },
    }),
  );
  /** What a member asks for, for whoever can answer it: nobody else reads why somebody wants something. */
  const waiting = Effect.fnUntraced(function* (member: Pick<Contact, "id" | "request" | "rights">) {
    const open = openOf(member.request, now);
    return open === null ? null : { ...open, isAllowable: yield* Effect.isSuccess(extended(member, open.permissions)) };
  });
  const others = yield* Effect.forEach(yield* list, ({ grants, request, rights, ...contact }) =>
    Effect.gen(function* () {
      if (rights === null) return [];
      const isChangeable =
        Option.isNone(beyond(own, standingAt({ copies: [], grants, rights }, now))) && own?.id !== contact.id;
      const wanted = isChangeable ? yield* waiting({ id: contact.id, request, rights }) : null;
      return [{ ...contact, rights, isChangeable, grants: currentOf(grants, now), request: wanted }];
    }),
  );
  return {
    owner: { ...Struct.pick(owner, ["name", "email", "lastLoginAt"]), isTwoStep: isTwoStep(owner) },
    others: Array.flatten(others),
    held: heldBy(own),
    websites: yield* websites,
  } satisfies Members;
}).pipe(Effect.withSpan("Contacts.members"));
