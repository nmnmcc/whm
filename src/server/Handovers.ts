/**
 * How an account gets another owner. Its owner offers it to a member, and nothing changes before that one accepts. Staff
 * give it at once.
 */
import { and, eq, gte, isNull, ne } from "drizzle-orm";
import { Array, Effect, Predicate, Struct } from "effect";

import { contactName, type HandoverOffer, type HandoverView, longestOffer } from "#domain/Accounts";
import * as CalendarDate from "#domain/CalendarDate";
import { allRights, isCopied, isOver, sets } from "#domain/ContactRights";
import { NotFound } from "#domain/Errors";
import type { ContactId, UserId } from "#domain/Ids";
import type { OwnInvitation } from "#domain/Users";
import type { NamedSet } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import * as Authors from "./Authors.ts";
import * as Contacts from "./Contacts.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Invitations from "./Invitations.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { isTwoStep, requireProvenActor } from "./Logins.ts";
import { Account, asked, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import * as Payer from "./Payer.ts";
import * as Payments from "./Payments.ts";

const { contacts, handovers } = tables;

/** The offer that holds now. */
const offered = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  return yield* read.query.handovers.findFirst({ where: { customerId: customer.id, until: { gte: today } } });
});

/** Whom the account can be offered, what follows once somebody accepts, and what is offered now. */
export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { id: customerId, ownerId } = customer;
  const owner = yield* known(
    read.query.users.findFirst({ where: { id: ownerId }, columns: { name: true, email: true } }),
  );
  const methods = yield* read.query.payMethods.findMany({
    where: { customerId },
    columns: { label: true },
    orderBy: { position: "asc" },
  });
  const unpaid = yield* read.query.invoices.findMany({
    where: { customerId, status: "unpaid" },
    columns: { number: true, buyer: true },
    orderBy: { dueOn: "asc", id: "asc" },
  });
  const joined = yield* read.query.contacts.findMany({
    where: { customerId, userId: { isNotNull: true } },
    with: { user: { columns: { email: true, totpSecret: true }, with: { passkeys: { columns: { id: true } } } } },
    orderBy: { name: "asc", id: "asc" },
  });
  const { today } = yield* Office;
  const offer = yield* offered;
  return {
    owner: owner.name,
    members: Array.flatMap(joined, ({ user, ...contact }) =>
      Predicate.isNull(user) || isOver(contact.rights, today)
        ? []
        : [
            {
              ...Struct.pick(contact, ["id", "email"]),
              name: contactName(contact),
              isTwoStep: isTwoStep(user),
              isReachedThere: user.email === contact.email,
            },
          ],
    ),
    movesMails: customer.email === owner.email,
    payMethods: Array.map(methods, Struct.get("label")),
    unpaid: Array.flatMap(unpaid, ({ buyer: { company, name }, number }) =>
      number === null ? [] : [{ number, buyer: company === "" ? name : company }],
    ),
    offer: offer ?? null,
  } satisfies HandoverView;
}).pipe(Effect.withSpan("Handovers.view"));

/** Offers the account to a member. Whoever had an offer from before finds it no more. */
export const offer = Effect.fn("Handovers.offer")(function* ({ contactId, role, until }: HandoverOffer) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const { rights, userId, ...contact } = yield* Contacts.contactOf(contactId);
  if (Predicate.isNull(userId) || isOver(rights, today)) return yield* refuse("contact_not_member");
  if (CalendarDate.isBefore(until, today) || CalendarDate.daysUntil(today, until) > longestOffer) {
    return yield* refuse("handover_day_out_of_reach");
  }
  const values = { contactId, role, until };
  yield* writer
    .insert(handovers)
    .values({ customerId: customer.id, ...values })
    .onConflictDoUpdate({ target: handovers.customerId, set: values });
  yield* mail(
    { _tag: "Person", person: { _tag: "User", id: userId } },
    { _tag: "AccountOffered", customerId: customer.id, until },
  );
  return yield* auditAccount({ _tag: "AccountOffered", name: contactName(contact), until });
});

/** Uses up what is offered, to anybody or to one of the members. */
const take = Effect.fnUntraced(function* (contactId?: ContactId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const taken = yield* asked(
    first(
      writer
        .delete(handovers)
        .where(
          and(
            eq(handovers.customerId, customer.id),
            gte(handovers.until, today),
            contactId === undefined ? undefined : eq(handovers.contactId, contactId),
          ),
        )
        .returning(),
    ),
  );
  return { role: taken.role, contact: yield* Contacts.contactOf(taken.contactId) };
});

/** Takes the offer back. */
export const withdraw = Effect.gen(function* () {
  const { contact } = yield* take();
  yield* auditAccount({ _tag: "OfferWithdrawn", name: contactName(contact) });
}).pipe(Effect.withSpan("Handovers.withdraw"));

/**
 * Makes a contact the owner, who becomes a contact in turn. What either has asked stays theirs, and so do the payment
 * methods of the owner until then: they are forgotten here.
 */
const give = Effect.fnUntraced(function* (next: typeof contacts.$inferSelect, role: NamedSet) {
  const writer = yield* Writer;
  const { read } = yield* Database;
  const { now } = yield* Office;
  const { customer } = yield* Account;
  const customerId = customer.id;
  if (Predicate.isNull(next.userId)) return yield* refuse("contact_not_member");
  const before = yield* known(read.query.users.findFirst({ where: { id: customer.ownerId } }));
  const after = yield* known(read.query.users.findFirst({ where: { id: next.userId } }));
  // Nobody is an owner and a member at once, and an owner has nothing to ask for.
  const outside = { userId: null, joinedAt: null, grants: [], request: null };
  yield* writer.update(contacts).set(outside).where(eq(contacts.id, next.id));
  yield* Accounts.update({ ownerId: after.id });
  const rights = { ...allRights, permissions: sets[role] };
  const member = {
    userId: before.id,
    joinedAt: now,
    ...Struct.pick(before, ["language", "lastLoginAt", "name"]),
    rights,
  };
  // Their address may stand among the contacts already, for copies of mails or an invitation. That place is theirs.
  const place = yield* first(
    writer
      .select()
      .from(contacts)
      .where(and(eq(contacts.customerId, customerId), eq(contacts.email, before.email), ne(contacts.id, next.id))),
  );
  if (place !== undefined) yield* Invitations.withdraw(place.id);
  const former = yield* known(
    first(
      place === undefined
        ? writer
            .insert(contacts)
            .values({ customerId, email: before.email, ...member, copies: [] })
            .returning({ id: contacts.id })
        : writer
            .update(contacts)
            .set({ ...member, copies: Array.filter(place.copies, isCopied(rights)) })
            .where(and(eq(contacts.id, place.id), isNull(contacts.userId)))
            .returning({ id: contacts.id }),
    ),
  );
  yield* Authors.handOver(customerId, former.id);
  // Invoices that were written to the new owner as a contact are written to the customer, who they are now.
  yield* Payer.release(next.id);
  yield* writer.delete(contacts).where(eq(contacts.id, next.id));
  yield* writer.delete(handovers).where(eq(handovers.customerId, customerId));
  yield* Payments.forgetAll;
  yield* auditAccount({ _tag: "OwnerChanged", owner: after.name });
  const message = { _tag: "OwnerChanged", customerId } as const;
  yield* Effect.forEach([before, after], (user) =>
    mail({ _tag: "Person", person: { _tag: "User", id: user.id } }, message),
  );
  return customer.email === before.email ? yield* Accounts.moveTo(after.email) : undefined;
});

/** Gives the account to a member at once, as staff do. */
export const giveNow = Effect.fn("Handovers.giveNow")(function* (id: ContactId) {
  yield* requireProvenActor;
  yield* give(yield* Contacts.contactOf(id), "everything");
});

/** What somebody is offered now. Whoever does not get into an account any more does not get the whole of it. */
const toPerson = Effect.fnUntraced(function* (userId: UserId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const found = yield* read.query.handovers.findMany({
    where: { until: { gte: today }, contact: { userId, customer: { status: { ne: "closed" } } } },
    with: { contact: { with: { customer: { with: { owner: { columns: { name: true } } } } } } },
    orderBy: { until: "asc" },
  });
  return Array.filter(found, ({ contact }) => !isOver(contact.rights, today));
});

/** The accounts whose owner somebody is to be, as invitations as which they stand beside the others. */
export const listOwn = Effect.fn("Handovers.listOwn")(function* (userId: UserId) {
  return Array.map(yield* toPerson(userId), ({ contact: { customer, id }, until }): OwnInvitation => ({
    id,
    account: customer.name,
    owner: customer.owner?.name ?? null,
    rights: null,
    until,
  }));
});

/** Does something with what somebody is offered, on the locked account. Somebody else may have used it up meanwhile. */
const answering = <A, E, R>(
  userId: UserId,
  contactId: ContactId,
  answer: (taken: Effect.Success<ReturnType<typeof take>>) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const found = Array.findFirst(yield* toPerson(userId), (one) => one.contactId === contactId);
    const { customerId } = yield* Effect.mapError(Effect.fromOption(found), () => new NotFound());
    yield* withAccount(customerId)(Effect.flatMap(take(contactId), answer));
    return customerId;
  });

/** Makes somebody the owner of the account that they are offered, and says which one it is. */
export const accept = Effect.fn("Handovers.accept")((userId: UserId, contactId: ContactId) =>
  answering(userId, contactId, ({ contact, role }) => give(contact, role)),
);

/** Leaves the account with its owner, who is told. */
export const decline = Effect.fn("Handovers.decline")((userId: UserId, contactId: ContactId) =>
  answering(
    userId,
    contactId,
    Effect.fnUntraced(function* ({ contact }) {
      const { customer } = yield* Account;
      const name = contactName(contact);
      yield* auditAccount({ _tag: "OfferDeclined", name });
      yield* mail(
        { _tag: "Person", person: { _tag: "User", id: customer.ownerId } },
        { _tag: "OfferDeclined", customerId: customer.id, name },
      );
    }),
  ),
);
