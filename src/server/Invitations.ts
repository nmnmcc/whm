/**
 * The invitations into an account. Each is for one contact and good for a week. Whoever sent it hears of it if somebody
 * declines, or comes too late and wants another one.
 */
import { and, eq, isNull } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Predicate, Redacted, Struct } from "effect";

import { contactName } from "#domain/Accounts";
import type { CalendarDate } from "#domain/CalendarDate";
import { couldInvite, isOver, type Standing } from "#domain/ContactRights";
import { NotFound } from "#domain/Errors";
import type { ContactId, UserId } from "#domain/Ids";
import type { InvitationView } from "#domain/Users";

import { Actor, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, auditAccount, first, Office, withAccount } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Site from "./Site.ts";

const { invitations } = tables;

type Contact = typeof tables.contacts.$inferSelect;

const sending: Limits.Limit = { limit: 20, window: "1 hour" };

/** Voids the invitation of a contact. */
export const withdraw = Effect.fnUntraced(function* (id: ContactId) {
  const writer = yield* Writer;
  yield* writer.delete(invitations).where(eq(invitations.contactId, id));
});

/** Asks a contact to come into the account. The link works for whoever follows it first, and one from before no more. */
export const send = Effect.fn("Invitations.send")(function* ({
  customerId,
  id: contactId,
}: Pick<Contact, "customerId" | "id">) {
  yield* Limits.allow(["invite", customerId], sending);
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { now: sentAt } = yield* Office;
  yield* withdraw(contactId);
  const { digest, token } = yield* Tokens.make;
  const until = DateTime.addDuration(sentAt, Duration.days(7));
  yield* writer.insert(invitations).values({
    contactId,
    digest,
    inviterId: actor._tag === "User" ? actor.id : null,
    sentAt,
    expiresAt: until,
  });
  const { href } = yield* Site.tokenPage("invite", token);
  const link = Redacted.make(href);
  yield* mail({ _tag: "Contact", id: contactId }, { _tag: "AccountInvitation", contactId, link, until });
});

/** An invitation with all that it is about. */
export const details = {
  inviter: { columns: { id: true, name: true } },
  contact: { with: { customer: { with: { owner: { columns: { id: true, name: true } } } } } },
} as const;

/** The invitation with a link, if the account can still be entered. */
const withToken = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const digest = yield* Tokens.digestOf(token);
  return yield* first(
    read.query.invitations.findMany({
      where: { digest: { eq: digest }, contact: { customer: { status: { ne: "closed" } } } },
      with: details,
      limit: 1,
    }),
  );
});

export type Found = NonNullable<Effect.Success<ReturnType<typeof withToken>>>;

type Member = Pick<Contact, "grants" | "rights" | "userId">;

/**
 * Whether an invitation stands in an account as it is now: its week is not over, it would not lead nowhere as the time
 * is over for which somebody is let in, and whoever sent it could send it still. A member who has left, was removed or
 * may no more say who gets in backs none, so that nobody comes back by an address to which they sent one before.
 */
export const standing =
  ({
    members,
    now,
    ownerId,
    today,
  }: {
    readonly ownerId: UserId | null;
    /** Who is in the account besides its owner. */
    readonly members: ReadonlyArray<Member>;
    readonly now: DateTime.Utc;
    readonly today: CalendarDate;
  }) =>
  ({ expiresAt, inviterId }: Pick<Found, "expiresAt" | "inviterId">, invited: Standing): boolean =>
    DateTime.isGreaterThan(expiresAt, now) &&
    !isOver(invited.rights, today) &&
    (inviterId === null ||
      inviterId === ownerId ||
      Array.some(members, (member) => member.userId === inviterId && couldInvite(member, invited, now, today)));

/** Whether somebody can still accept. */
export const isOpen = Effect.fnUntraced(function* (invitation: Pick<Found, "contact" | "expiresAt" | "inviterId">) {
  const { read } = yield* Database;
  const { now, today } = yield* Office;
  const { contact, inviterId } = invitation;
  const { customer, customerId } = contact;
  const members =
    inviterId === null
      ? []
      : yield* read.query.contacts.findMany({
          where: { customerId, userId: inviterId },
          columns: { grants: true, rights: true, userId: true },
        });
  return standing({ ownerId: customer.ownerId, members, now, today })(invitation, contact);
});

/** An invitation that can be followed with its link. */
export const open = Effect.fn("Invitations.open")(function* (token: Redacted.Redacted) {
  const found = yield* withToken(token);
  return found !== undefined && (yield* isOpen(found)) ? found : yield* refuse("link_expired");
});

/**
 * Uses an invitation up, once the account is locked. Since it was found, somebody else may have done so, or it may have
 * been sent again, to another address or with other rights.
 */
export const take = Effect.fnUntraced(function* ({ digest }: Pick<Found, "digest">) {
  const writer = yield* Writer;
  const taken = yield* writer
    .delete(invitations)
    .where(eq(invitations.digest, digest))
    .returning({ contactId: invitations.contactId });
  return Array.isReadonlyArrayEmpty(taken) ? yield* refuse("link_expired") : undefined;
});

/** To what somebody is invited, for whoever has the link. */
export const view = Effect.fn("Invitations.view")(function* (token: Redacted.Redacted) {
  yield* admit;
  const { read } = yield* Database;
  const found = yield* withToken(token);
  if (found === undefined) return null;
  const { contact, expiresAt, inviter, sentAt, wantedAt } = found;
  const { customer, email, name, rights } = contact;
  if (rights === null) return null;
  if (!(yield* isOpen(found))) {
    return { _tag: "Over", sentAt, expiresAt, isAsked: Predicate.isNotNull(wantedAt) } satisfies InvitationView;
  }
  const known = yield* read.query.users.findFirst({ where: { email }, columns: { id: true } });
  return {
    _tag: "Open",
    account: customer.name,
    owner: customer.owner?.name ?? null,
    inviter: inviter === null || inviter.id === customer.ownerId ? null : inviter.name,
    rights,
    name,
    email,
    isKnown: known !== undefined,
    expiresAt,
  } satisfies InvitationView;
});

/** Tells whoever sent an invitation, or the owner if they have no say any more in who gets into the account. */
export const tellInviter = Effect.fnUntraced(function* (
  inviterId: Found["inviterId"],
  tag: "InvitationDeclined" | "InvitationWanted",
  name: string,
) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const inviter =
    inviterId === null
      ? undefined
      : yield* read.query.contacts.findFirst({ where: { customerId: customer.id, userId: inviterId } });
  const rights = inviter?.rights ?? null;
  const hasSay = rights !== null && rights.permissions.includes("contacts") && !isOver(rights, today);
  const id = hasSay && inviterId !== null ? inviterId : customer.ownerId;
  yield* mail({ _tag: "Person", person: { _tag: "User", id } }, { _tag: tag, customerId: customer.id, name });
});

const answering: Limits.Limit = { limit: 20, window: "1 hour" };

/** What a visitor has to pass who does something with the link of an invitation. */
export const admit = Effect.gen(function* () {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["invitation", Limits.visitorOf(ip)], answering);
});

/** Asks for a new link when the time of one is over. Whoever sent it is told once for each. */
export const askAnew = Effect.fn("Invitations.askAnew")(function* (token: Redacted.Redacted) {
  yield* admit;
  const found = yield* withToken(token);
  if (found === undefined || (yield* isOpen(found))) return yield* new NotFound();
  const { contact, inviterId } = found;
  return yield* withAccount(contact.customerId)(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now: wantedAt } = yield* Office;
      const wanted = yield* first(
        writer
          .update(invitations)
          .set({ wantedAt })
          .where(and(eq(invitations.digest, found.digest), isNull(invitations.wantedAt)))
          .returning({ contactId: invitations.contactId }),
      );
      if (wanted === undefined) return;
      const name = contactName(Struct.pick(contact, ["email", "name"]));
      yield* auditAccount({ _tag: "InvitationWanted", name });
      yield* tellInviter(inviterId, "InvitationWanted", name);
    }),
  );
});
