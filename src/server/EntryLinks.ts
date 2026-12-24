/**
 * Links that sign someone in. A program of the operator that knows its users
 * already, such as a portal, asks for one when somebody wants to go on here.
 *
 * Whoever has the link comes in, without a password and without a second step.
 * So it works once and only for some minutes, the operator has to allow it at
 * all, and a customer can refuse it. It leads into one account, and who comes
 * in by it does nothing there that asks for more than being signed in.
 */
import { and, eq, gt } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, type Redacted } from "effect";

import { CustomerRoute } from "#customer/routes";
import { NotFound } from "#domain/Errors";
import type { CustomerId, UserId } from "#domain/Ids";
import type { EntryRequest } from "#domain/Users";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { Account, auditAccount, first, Office, withAccount } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Sessions from "./Sessions.ts";
import { entryPage, pageBelow } from "./Site.ts";

const { customers, tokens } = tables;

const validFor = Duration.minutes(5);

const requireAllowed = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (customer.status === "closed") return yield* refuse("account_closed");
  return settings.entryLinks && customer.entryLinks ? undefined : yield* refuse("entry_links_off");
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

/** Signs in whoever has the link. Answers the token of the session. */
export const follow = Effect.fn("EntryLinks.follow")(function* (token: Redacted.Redacted) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const digest = yield* Tokens.digestOf(token);
  const taken = yield* first(
    writer
      .delete(tokens)
      .where(and(eq(tokens.digest, digest), eq(tokens.purpose, "enter"), gt(tokens.expiresAt, now)))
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

/** Says whether there may be such links for the account. Those that were made before work no more if not. */
export const allow = Effect.fn("EntryLinks.allow")(function* (allowed: boolean) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer.update(customers).set({ entryLinks: allowed }).where(eq(customers.id, customer.id));
  yield* auditAccount({ _tag: "EntryLinksAllowed", on: allowed });
});
