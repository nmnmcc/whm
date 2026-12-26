/**
 * How somebody comes into an account to which they are invited, or says that they do not want to. The link from the mail
 * is enough for either. Whoever signs in with the address to which it went finds the invitation without it.
 */
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Predicate, type Redacted } from "effect";

import { contactName } from "#domain/Accounts";
import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { ContactId, CustomerId, UserId } from "#domain/Ids";
import type { InvitationAnswer, OwnInvitation } from "#domain/Users";

import { Actor, asThemselves, columns } from "./Actor.ts";
import * as Blocks from "./Blocks.ts";
import * as Credentials from "./Credentials.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as FirstKeys from "./FirstKeys.ts";
import * as Handovers from "./Handovers.ts";
import * as Invitations from "./Invitations.ts";
import * as Logins from "./Logins.ts";
import { asked, auditAccount, auditPerson, inquiry, Office, operation, withAccount } from "./Operation.ts";
import * as Sessions from "./Sessions.ts";
import * as SignIns from "./SignIns.ts";
import * as Users from "./Users.ts";

const { contacts } = tables;

/** Lets someone into the account that they were invited to. The invitation is over with that. */
const join = Effect.fnUntraced(function* (id: UserId, invitation: Invitations.Found) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { customerId, id: contactId, name } = invitation.contact;
  const own = Predicate.isNull(name) ? yield* Users.introduced(id) : {};
  yield* withAccount(customerId)(
    Effect.gen(function* () {
      yield* Invitations.take(invitation);
      yield* writer
        .update(contacts)
        .set({ ...own, userId: id, joinedAt: now })
        .where(eq(contacts.id, contactId));
      yield* auditPerson({ _tag: "User", id }, { _tag: "AccountJoined" }, customerId);
    }),
  );
  return customerId;
});

/** Goes on in an account. One that demands a second step waits until they have set one up. */
const goOn = Effect.fnUntraced(function* (id: UserId, session: Redacted.Redacted, customerId: CustomerId) {
  const { needsSecondStep } = yield* Sessions.membershipOf(id, customerId);
  if (!needsSecondStep) yield* Sessions.choose(id, session, customerId);
  return customerId;
});

/** Lets somebody in who is signed in, and goes on in that account. */
const comeIn = Effect.fnUntraced(function* (id: UserId, session: Redacted.Redacted, invitation: Invitations.Found) {
  return yield* goOn(id, session, yield* join(id, invitation));
});

/**
 * Follows an invitation as someone who is signed in. If it went to the address with which they sign in, that shows that
 * it is theirs. If not, they must have shown it before: the account would let in whoever reads the mails there.
 */
export const accept = Effect.fn("Joining.accept")(function* (
  id: UserId,
  session: Redacted.Redacted,
  token: Redacted.Redacted,
) {
  yield* Invitations.admit;
  const invitation = yield* Invitations.open(token);
  const person = { _tag: "User", id } as const;
  yield* Credentials.prove(person, invitation.contact.email, session);
  yield* Logins.holdProven(person);
  return yield* comeIn(id, session, invitation);
});

/** The open invitations that went to the address of somebody, if they have shown that it is theirs. */
const ofPerson = Effect.fnUntraced(function* (id: UserId) {
  const { read } = yield* Database;
  const { email, verifiedAt } = yield* Logins.byPerson({ _tag: "User", id });
  if (Predicate.isNull(verifiedAt)) return [];
  const found = yield* read.query.invitations.findMany({
    where: {
      contact: {
        email,
        // Nobody is in an account twice.
        customer: { status: { ne: "closed" }, ownerId: { ne: id }, NOT: { contacts: { userId: id } } },
      },
    },
    with: Invitations.details,
    orderBy: { sentAt: "desc" },
  });
  return yield* Effect.filter(found, Invitations.isOpen);
});

const isMember = Effect.fnUntraced(function* (userId: UserId, id: ContactId) {
  const { read } = yield* Database;
  return Predicate.isNotUndefined(yield* read.query.contacts.findFirst({ where: { id, userId } }));
});

const oneOf = Effect.fnUntraced(function* (id: UserId, contactId: ContactId) {
  const found = Array.findFirst(yield* ofPerson(id), (one) => one.contactId === contactId);
  return yield* Effect.mapError(Effect.fromOption(found), () => new NotFound());
});

/** What somebody finds without the link of a mail: the accounts that they are offered, and into which they are invited. */
export const listOwn = Effect.fn("Joining.listOwn")(function* (id: UserId) {
  const { settings } = yield* Office;
  const invited = Array.flatMap(yield* ofPerson(id), ({ contact, expiresAt }): ReadonlyArray<OwnInvitation> => {
    const { customer, id: contactId, rights } = contact;
    const until = CalendarDate.ofInstant(DateTime.setZone(expiresAt, settings.timeZone));
    return rights === null
      ? []
      : [{ id: contactId, account: customer.name, owner: customer.owner?.name ?? null, rights, until }];
  });
  return [...(yield* Handovers.listOwn(id)), ...invited];
});

/** Accepts one of the invitations among these. */
export const acceptOwn = Effect.fn("Joining.acceptOwn")(function* (
  id: UserId,
  session: Redacted.Redacted,
  contactId: ContactId,
) {
  yield* Logins.holdProven({ _tag: "User", id });
  return yield* comeIn(id, session, yield* oneOf(id, contactId));
});

/** Takes an account that somebody is offered, and goes on in it as its owner. */
export const takeOver = Effect.fn("Joining.takeOver")(function* (
  id: UserId,
  session: Redacted.Redacted,
  contactId: ContactId,
) {
  yield* Logins.holdProven({ _tag: "User", id });
  return yield* goOn(id, session, yield* Handovers.accept(id, contactId));
});

/**
 * Notes that an address belongs to whoever has the link of the invitation that went there, as a code would show it.
 * Answers the token for the browser, with which they say next who they are.
 */
export const begin = Effect.fn("Joining.begin")(function* (token: Redacted.Redacted) {
  yield* Invitations.admit;
  const { contact } = yield* Invitations.open(token);
  return yield* SignIns.introduce(contact.email);
});

/**
 * Follows an invitation as someone who has not signed in here before, with the address that their browser has shown to be
 * theirs. Answers the token of the session, and recovery codes if they sign in with a passkey from then on.
 */
export const answer = Effect.fn("Joining.answer")(function* (
  begun: Redacted.Redacted,
  { key, token, ...profile }: InvitationAnswer,
) {
  const { ip } = columns(yield* Actor);
  yield* Blocks.admit("accounts");
  yield* Invitations.admit;
  // Strangers do not make wsctl hash passwords without a link.
  yield* inquiry(Invitations.open(token));
  const newcomer = yield* inquiry(SignIns.newcomer(begun));
  // An invitation makes nobody whom the operator would not let make an account.
  yield* Blocks.admitMail(newcomer.email);
  const passwordHash = yield* FirstKeys.hashOf(key);
  return yield* operation(
    Effect.gen(function* () {
      const { now: verifiedAt } = yield* Office;
      const invitation = yield* Invitations.open(token);
      yield* SignIns.take(begun, "new_account");
      const person = yield* Users.add({ ...profile, ...newcomer, passwordHash, verifiedAt });
      const codes = yield* FirstKeys.keep(person, key);
      yield* join(person.id, invitation).pipe(asThemselves(person, ip));
      return { codes, token: yield* Sessions.begin(person, ["mail"]) };
    }),
  );
});

/**
 * Turns an invitation down. Whoever was only written down by their address is forgotten, and whoever got mails of the
 * account before still gets them.
 */
const turnDown = Effect.fnUntraced(function* (invitation: Invitations.Found) {
  const { contactId, inviterId } = invitation;
  yield* withAccount(invitation.contact.customerId)(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { read } = yield* Database;
      yield* Invitations.take(invitation);
      const contact = yield* asked(read.query.contacts.findFirst({ where: { id: contactId } }));
      yield* Predicate.isNull(contact.name)
        ? writer.delete(contacts).where(eq(contacts.id, contactId))
        : writer.update(contacts).set({ rights: null }).where(eq(contacts.id, contactId));
      const name = contactName(contact);
      yield* auditAccount({ _tag: "InvitationDeclined", name });
      yield* Invitations.tellInviter(inviterId, "InvitationDeclined", name);
    }),
  );
});

/** Declines an invitation with its link. Nobody has to sign in for that. */
export const decline = Effect.fn("Joining.decline")(function* (token: Redacted.Redacted) {
  yield* Invitations.admit;
  yield* turnDown(yield* Invitations.open(token));
});

/** Declines what somebody found without the link. */
export const declineOwn = Effect.fn("Joining.declineOwn")(function* (id: UserId, contactId: ContactId) {
  yield* (yield* isMember(id, contactId)) ? Handovers.decline(id, contactId) : turnDown(yield* oneOf(id, contactId));
});
