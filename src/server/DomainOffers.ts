/**
 * How a domain gets from one customer to another by themselves. It is offered to an address, and nothing changes before
 * somebody who reads the mails there takes it into an account of theirs. Staff move it at once.
 */
import { and, eq } from "drizzle-orm";
import { Array, Effect, Equal, Predicate, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { mayStill } from "#domain/ContactRights";
import { type DomainOfferInput, type DomainTerms, offeredFor, type OfferedDomain } from "#domain/DomainOffers";
import { NotFound } from "#domain/Errors";
import type { CustomerId, DomainId, UserId } from "#domain/Ids";
import type { Email } from "#domain/Text";
import { LiveDomainStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as Holdings from "./Holdings.ts";
import { mail, mailCustomer } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Logins from "./Logins.ts";
import { Account, asked, auditAccount, first, lockAccounts, Office, withAccount } from "./Operation.ts";
import * as Renewals from "./Renewals.ts";

const { domainOffers } = tables;

const byAccount: Limits.Limit = { limit: 20, window: "1 hour" };
const toAddress: Limits.Limit = { limit: 10, window: "1 day" };

/** An offer with the domain, whose it is, and who is in that account. */
const details = {
  domain: {
    with: {
      customer: {
        columns: { currency: true, name: true, ownerId: true },
        with: { contacts: { columns: { grants: true, rights: true, userId: true } } },
      },
    },
  },
} as const;

/**
 * Those of the open offers that stand: whoever made them could do so still. A member who has left, was removed or may
 * no more give domains away offers none, so that nobody gets one by an address that they named before.
 */
const standing = Effect.fnUntraced(function* (where: { readonly domainId: DomainId } | { readonly email: Email }) {
  const { read } = yield* Database;
  const { now, today } = yield* Office;
  const open = yield* read.query.domainOffers.findMany({
    where: { ...where, until: { gte: today }, domain: { status: { in: [...LiveDomainStatus.literals] } } },
    with: details,
    orderBy: { until: "asc", domainId: "asc" },
  });
  return Array.filter(
    open,
    ({ domain: { customer, name }, offererId }) =>
      customer.ownerId === offererId ||
      Array.some(
        customer.contacts,
        (member) =>
          member.userId === offererId &&
          mayStill(member, "domains.transfer", now, today) &&
          (member.rights?.website ?? name) === name,
      ),
  );
});

/** To whom a domain is offered now, if to anybody. */
export const ofDomain = Effect.fn("DomainOffers.ofDomain")(function* (id: DomainId) {
  const [offer] = yield* standing({ domainId: id });
  return offer === undefined ? null : Struct.pick(offer, ["email", "until"]);
});

/**
 * Offers a domain of the account to an address. Whoever had an offer from before finds it no more. The answer does not
 * say whether anybody has an account with that address, as whoever has none can open one.
 */
export const offer = Effect.fn("DomainOffers.offer")(function* (
  offererId: UserId,
  id: DomainId,
  { email }: DomainOfferInput,
) {
  yield* Logins.requireProvenActor;
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const { domain } = yield* Holdings.leavingDomain(id);
  yield* Limits.allow(["domainOffers", customer.id], byAccount);
  yield* Limits.allow(["domainOffers", email], toAddress);
  const values = { offererId, email, until: CalendarDate.addDays(today, offeredFor) };
  yield* writer
    .insert(domainOffers)
    .values({ domainId: id, ...values })
    .onConflictDoUpdate({ target: domainOffers.domainId, set: values });
  const reader = yield* read.query.users.findFirst({ where: { email }, columns: { language: true } });
  const { language } = reader ?? customer;
  yield* mail({ _tag: "Newcomer", email, language }, { _tag: "DomainOffered", domainId: id, until: values.until });
  yield* auditAccount({ _tag: "DomainOffered", ...Domains.reference(domain), to: email, until: values.until });
});

/** Uses up what is offered of a domain, to anybody or to one address. */
const take = Effect.fnUntraced(function* (id: DomainId, email?: Email) {
  const writer = yield* Writer;
  return yield* asked(
    first(
      writer
        .delete(domainOffers)
        .where(and(eq(domainOffers.domainId, id), email === undefined ? undefined : eq(domainOffers.email, email)))
        .returning(),
    ),
  );
});

/** Takes the offer of a domain back. */
export const withdraw = Effect.fn("DomainOffers.withdraw")(function* (id: DomainId) {
  const domain = yield* Domains.domainOf(id);
  const { email } = yield* take(id);
  yield* auditAccount({ _tag: "DomainOfferWithdrawn", ...Domains.reference(domain), to: email });
});

/** What somebody can take over, which is only what was offered to the address that they have shown to be theirs. */
const toPerson = Effect.fnUntraced(function* (userId: UserId) {
  const { read } = yield* Database;
  const { email, ...person } = yield* asked(read.query.users.findFirst({ where: { id: userId }, ...Logins.proof }));
  return Logins.isProven(person) ? yield* standing({ email }) : [];
});
type Offered = Effect.Success<ReturnType<typeof toPerson>>[number]["domain"];

/** What the account would pay for a domain from then on. */
const termsOf = Effect.fnUntraced(function* ({ autoRenew, customer: giver, id, nextDue, years }: Offered) {
  const { customer } = yield* Account;
  if (giver.currency !== customer.currency) return null;
  return {
    from: nextDue,
    renewal: yield* Renewals.costOfNext(id),
    years,
    isAutomatic: autoRenew,
  } satisfies DomainTerms;
});

/** The domains that somebody can take over into the account. */
export const list = Effect.fn("DomainOffers.list")(function* (userId: UserId) {
  const { customer } = yield* Account;
  const found = Array.filter(yield* toPerson(userId), ({ domain }) => domain.customerId !== customer.id);
  return yield* Effect.forEach(found, ({ domain, until }) =>
    Effect.map(termsOf(domain), (terms): OfferedDomain => ({
      ...Struct.pick(domain, ["id", "name", "expiresOn"]),
      giver: domain.customer.name,
      until,
      terms,
    })),
  );
});

/** What somebody is offered of a domain. */
const offeredTo = Effect.fnUntraced(function* (userId: UserId, id: DomainId) {
  const found = Array.findFirst(yield* toPerson(userId), ({ domainId }) => domainId === id);
  return yield* Effect.mapError(Effect.fromOption(found), () => new NotFound());
});

/** Moves a domain into an account of whom it was offered to, if it still costs what they have read. */
export const accept = Effect.fn("DomainOffers.accept")(function* (
  userId: UserId,
  to: CustomerId,
  id: DomainId,
  accepted: DomainTerms,
) {
  yield* Logins.requireProvenActor;
  const { domain } = yield* offeredTo(userId, id);
  yield* lockAccounts([domain.customerId, to]);
  // Whoever was faster may have taken it, or taken it back.
  const { domain: now, email } = yield* offeredTo(userId, id);
  yield* withAccount(to)(
    Effect.gen(function* () {
      const terms = yield* termsOf(now);
      if (Predicate.isNull(terms)) return yield* refuse("handover_other_currency");
      return Equal.equals(terms, accepted) ? undefined : yield* refuse("price_changed");
    }),
  );
  yield* take(id, email);
  yield* Holdings.give({ customerId: to, services: [], domains: [id], tickets: [], isRekeyed: false, isMailed: true });
});

/** Leaves a domain with its customer, who is told. */
export const decline = Effect.fn("DomainOffers.decline")(function* (userId: UserId, id: DomainId) {
  const { domain, email } = yield* offeredTo(userId, id);
  yield* withAccount(domain.customerId)(
    Effect.gen(function* () {
      yield* take(id, email);
      yield* auditAccount({ _tag: "DomainOfferDeclined", ...Domains.reference(domain), to: email });
      yield* mailCustomer(domain.customerId, { _tag: "DomainOfferDeclined", domainId: id, invited: email });
    }),
  );
});
