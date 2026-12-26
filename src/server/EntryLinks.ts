/**
 * Links that sign someone in. A program of the operator that knows its users
 * already, such as a portal, asks for one when somebody wants to go on here.
 *
 * Whoever has the link comes in, without a password and without a second step.
 * So it works once and only for some minutes, the operator has to allow it at
 * all, and a customer can refuse it. It leads into one account, and who comes
 * in by it does nothing there that asks for more than being signed in.
 */
import { and, eq, gt, isNull } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, type Redacted } from "effect";

import { CustomerRoute } from "#customer/routes";
import { NotFound } from "#domain/Errors";
import type { CustomerId, UserId } from "#domain/Ids";
import type { EntryRequest } from "#domain/Users";

import { Arrival } from "./Arrivals.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as Logins from "./Logins.ts";
import { Account, auditAccount, type Customer, first, Office, withAccount } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Sessions from "./Sessions.ts";
import { entryPage, pageBelow } from "./Site.ts";

const { customers, tokens } = tables;

const validFor = Duration.minutes(5);

/** Whether the operator has such links at all, and the customer has not refused them. */
export const areAllowed = ({ entryLinks }: Pick<Customer, "entryLinks">) =>
  Effect.map(Office, ({ settings }) => settings.entryLinks && entryLinks);

const requireAllowed = Effect.gen(function* () {
  const { customer } = yield* Account;
  if (customer.status === "closed") return yield* refuse("account_closed");
  return (yield* areAllowed(customer)) ? undefined : yield* refuse("entry_links_off");
});

/** The account, as one of those that someone gets into. */
const seatOf = Effect.fnUntraced(function* (userId: UserId, customerId: CustomerId) {
  const accounts = yield* Sessions.memberships(userId);
  return Array.findFirst(accounts, ({ id }) => id === customerId);
});

/** Makes a link into the account for one of those who get into it. */
export const make = Effect.fn("EntryLinks.make")(function* ({ to, userId }: EntryRequest) {
  const page = to === undefined ? Option.some(CustomerRoute.Home()) : yield* pageBelow(to);
  return Option.isNone(page) ? yield* new NotFound() : yield* into(page.value, userId);
});

/** Makes a link to a page of the account, for its owner unless someone else is named. */
export const into = Effect.fn("EntryLinks.into")(function* (page: CustomerRoute, userId?: UserId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now } = yield* Office;
  yield* requireAllowed;
  const id = userId ?? customer.ownerId;
  if (Option.isNone(yield* seatOf(id, customer.id))) return yield* new NotFound();
  const { digest, token } = yield* Tokens.make;
  const expiresAt = DateTime.addDuration(now, validFor);
  yield* writer.insert(tokens).values({ digest, purpose: "enter", userId: id, customerId: customer.id, expiresAt });
  const person = yield* writer.query.users.findFirst({ where: { id }, columns: { name: true } });
  yield* auditAccount({ _tag: "EntryLinkMade", name: person?.name ?? "" });
  return { url: yield* entryPage(token, page), expiresAt };
});

const isLink = (digest: Uint8Array) => and(eq(tokens.digest, digest), eq(tokens.purpose, "enter"));

/** Signs in whoever has the link. Answers the token of the session. */
export const follow = Effect.fn("EntryLinks.follow")(function* (token: Redacted.Redacted) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { device } = yield* Arrival;
  const digest = yield* Tokens.digestOf(token);
  const link = yield* first(writer.select({ userId: tokens.userId }).from(tokens).where(isLink(digest)));
  if (Predicate.isNullish(link?.userId)) return yield* refuse("link_expired");
  yield* Logins.hold({ _tag: "User", id: link.userId });
  const taken = yield* first(
    writer
      .update(tokens)
      .set({ usedAt: now, usedWith: device })
      .where(and(isLink(digest), gt(tokens.expiresAt, now), isNull(tokens.usedAt)))
      .returning(),
  );
  if (taken === undefined || Predicate.isNull(taken.userId) || Predicate.isNull(taken.customerId)) {
    return yield* refuse("link_expired");
  }
  const { customerId, userId } = taken;
  return yield* withAccount(customerId)(
    Effect.gen(function* () {
      yield* requireAllowed;
      // Whoever has been let out of the account since then does not come in.
      if (Option.isNone(yield* seatOf(userId, customerId))) return yield* refuse("link_expired");
      return yield* Sessions.beginByLink(userId, customerId);
    }),
  );
});

/** Why a link does not work any more, for whoever has it: with what somebody came in, or since when it is over. */
export const endOf = Effect.fn("EntryLinks.endOf")(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const digest = yield* Tokens.digestOf(token);
  const link = yield* first(read.select().from(tokens).where(isLink(digest)));
  if (link === undefined) return null;
  const { expiresAt, usedAt, usedWith } = link;
  if (Predicate.isNotNull(usedAt)) return { at: usedAt, usedWith };
  return DateTime.isLessThanOrEqualTo(expiresAt, now) ? { at: expiresAt, usedWith: null } : null;
});

/** Says whether there may be such links for the account. Those that were made before work no more if not. */
export const allow = Effect.fn("EntryLinks.allow")(function* (allowed: boolean) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer.update(customers).set({ entryLinks: allowed }).where(eq(customers.id, customer.id));
  yield* auditAccount({ _tag: "EntryLinksAllowed", on: allowed });
});
