/**
 * Who is signed in. A session is known by a random token, which the browser
 * keeps in a cookie and of which only the digest is stored. It ends by itself
 * when it has not been used for a while, and after a fixed time in any case.
 *
 * An administrator who acts for a customer has a session of that customer
 * besides their own. It names the administrator, and so does the log.
 */
import { and, eq, gt, isNotNull, isNull, ne } from "drizzle-orm";
import { DateTime, Duration, Effect, Option, Predicate, type Redacted } from "effect";
import { Base64 } from "effect/encoding";

import { type CustomerSession, grants, type StaffSession } from "#domain/Access";
import { Person } from "#domain/Person";
import { ContactPermission } from "#domain/Vocabulary";

import { Actor, columns } from "./Actor.ts";
import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { Account, auditAccount, first, Office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";

const { admins, contacts, customers, roles, sessions } = tables;

type Session = typeof sessions.$inferSelect;
type Seat = Pick<typeof sessions.$inferInsert, "adminId" | "contactId" | "customerId">;

/** How long a session lasts without being used, and at all. */
const lifetimeOf = ({ adminId }: Seat) =>
  Predicate.isNullish(adminId)
    ? { unused: Duration.days(14), total: Duration.days(90) }
    : { unused: Duration.hours(12), total: Duration.days(7) };

const start = Effect.fnUntraced(function* (seat: Seat) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { ip } = columns(yield* Actor);
  const { digest, token } = yield* Tokens.make;
  const expiresAt = DateTime.addDuration(now, lifetimeOf(seat).unused);
  yield* writer.insert(sessions).values({ ...seat, digest, ip, createdAt: now, expiresAt });
  return token;
});

const seatOf = Person.match({
  Admin: ({ id }): Seat => ({ adminId: id }),
  Customer: ({ id }): Seat => ({ customerId: id }),
  Contact: ({ id, customerId }): Seat => ({ customerId, contactId: id }),
});

/** Signs someone in. Answers the token of the session. */
export const begin = (person: Person) => start(seatOf(person)).pipe(Effect.withSpan("Sessions.begin"));

/** Lets an administrator act for the customer whose account it is. */
export const act = Effect.fn("Sessions.act")(function* ({ id }: Pick<StaffSession, "id">) {
  const { customer } = yield* Account;
  // Nobody is signed in to an account that is closed.
  if (customer.status === "closed") return yield* refuse("account_closed");
  yield* auditAccount({ _tag: "ActingBegun" });
  return yield* start({ adminId: id, customerId: customer.id });
});

const isOf = Person.match({
  Admin: ({ id }) => eq(sessions.adminId, id),
  Customer: ({ id }) => and(eq(sessions.customerId, id), isNull(sessions.contactId), isNull(sessions.adminId)),
  Contact: ({ id }) => eq(sessions.contactId, id),
});

/** Signs someone out everywhere, except where they are now. */
export const endAll = Effect.fn("Sessions.endAll")(function* (person: Person, here?: Redacted.Redacted) {
  const writer = yield* Writer;
  const kept = here === undefined ? undefined : ne(sessions.digest, yield* Tokens.digestOf(here));
  yield* writer.delete(sessions).where(and(isOf(person), kept));
});

/** Signs out. Who stops being an administrator also stops acting for customers. */
export const end = Effect.fn("Sessions.end")(function* (token: Redacted.Redacted) {
  const writer = yield* Writer;
  const ended = yield* first(
    writer
      .delete(sessions)
      .where(eq(sessions.digest, yield* Tokens.digestOf(token)))
      .returning(),
  );
  if (ended === undefined || Predicate.isNull(ended.adminId) || Predicate.isNotNull(ended.customerId)) return;
  yield* writer.delete(sessions).where(and(eq(sessions.adminId, ended.adminId), isNotNull(sessions.customerId)));
});

/** Gives a session more time once half of it is over, so that not every request writes. */
const prolong = Effect.fnUntraced(function* (session: Session, now: DateTime.Utc) {
  const { total, unused } = lifetimeOf(session);
  const expiresAt = DateTime.min(DateTime.addDuration(now, unused), DateTime.addDuration(session.createdAt, total));
  const isFresh = DateTime.isGreaterThan(session.expiresAt, DateTime.addDuration(now, Duration.times(unused, 0.5)));
  if (isFresh || DateTime.isLessThanOrEqualTo(expiresAt, session.expiresAt)) return;
  const { transaction } = yield* Database;
  yield* transaction(
    Writer.use((writer) => writer.update(sessions).set({ expiresAt }).where(eq(sessions.digest, session.digest))),
  ).pipe(Effect.orDie);
});

/** What a session of an administrator shows of them, besides the permissions of their role. */
export const staffColumns = {
  id: admins.id,
  name: admins.name,
  email: admins.email,
  language: admins.language,
  timeZone: admins.timeZone,
  notices: admins.notices,
  signature: admins.signature,
  afterAnswer: admins.afterAnswer,
};

const findStaff = Effect.fn("Sessions.staffOf")(function* (digest: Uint8Array) {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const found = yield* first(
    read
      .select({ session: sessions, staff: staffColumns, permissions: roles.permissions })
      .from(sessions)
      .innerJoin(admins, and(eq(admins.id, sessions.adminId), eq(admins.disabled, false)))
      .innerJoin(roles, eq(roles.id, admins.roleId))
      .where(and(eq(sessions.digest, digest), isNull(sessions.customerId), gt(sessions.expiresAt, now))),
  ).pipe(Effect.orDie);
  if (found === undefined) return Option.none<StaffSession>();
  yield* prolong(found.session, now);
  return Option.some<StaffSession>({ ...found.staff, permissions: found.permissions });
});

const findCustomer = Effect.fn("Sessions.customerOf")(function* (digest: Uint8Array) {
  const { read } = yield* Database;
  const now = yield* DateTime.now;
  const found = yield* first(
    read
      .select({
        session: sessions,
        customer: {
          id: customers.id,
          name: customers.name,
          email: customers.email,
          currency: customers.currency,
          language: customers.language,
          address: customers.address,
          timeZone: customers.timeZone,
          verifiedAt: customers.verifiedAt,
        },
        contact: {
          id: contacts.id,
          name: contacts.name,
          language: contacts.language,
          permissions: contacts.permissions,
        },
        staff: staffColumns,
        staffPermissions: roles.permissions,
      })
      .from(sessions)
      .innerJoin(customers, and(eq(customers.id, sessions.customerId), ne(customers.status, "closed")))
      .leftJoin(contacts, eq(contacts.id, sessions.contactId))
      .leftJoin(admins, and(eq(admins.id, sessions.adminId), eq(admins.disabled, false)))
      .leftJoin(roles, eq(roles.id, admins.roleId))
      .where(and(eq(sessions.digest, digest), gt(sessions.expiresAt, now))),
  ).pipe(Effect.orDie);
  if (found === undefined) return Option.none<CustomerSession>();
  const { contact, customer, session, staff, staffPermissions } = found;
  const { address, verifiedAt, ...shown } = customer;
  const account = {
    ...shown,
    region: address?.country ?? null,
    isVerified: Predicate.isNotNull(verifiedAt),
    permissions: ContactPermission.literals,
  };
  yield* prolong(session, now);
  if (Predicate.isNotNull(session.adminId)) {
    return Option.map(
      grants(staffPermissions ?? [], "customers") ? Option.fromNullOr(staff) : Option.none(),
      ({ id, name, language }): CustomerSession => ({ ...account, language, as: { _tag: "Staff", id, name } }),
    );
  }
  return Option.some<CustomerSession>(
    Predicate.isNull(contact)
      ? { ...account, as: { _tag: "Owner" } }
      : {
          ...account,
          language: contact.language,
          permissions: contact.permissions,
          as: { _tag: "Contact", id: contact.id, name: contact.name },
        },
  );
});

const rememberedStaff = remembering<Option.Option<StaffSession>>();
const rememberedCustomers = remembering<Option.Option<CustomerSession>>();

/** The administrator whose session has the token. */
export const staffOf = (token: Redacted.Redacted) =>
  Effect.flatMap(Tokens.digestOf(token), (digest) => rememberedStaff(Base64.encode(digest), findStaff(digest)));

/** The customer whose session has the token, and who it is that acts for them. */
export const customerOf = (token: Redacted.Redacted) =>
  Effect.flatMap(Tokens.digestOf(token), (digest) => rememberedCustomers(Base64.encode(digest), findCustomer(digest)));
