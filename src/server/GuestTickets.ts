/**
 * What becomes of the tickets of people without an account: they get a new link if they no longer have the one from a
 * mail, and have the tickets in an account of their own once they have one.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Predicate, Struct } from "effect";

import type { UserId } from "#domain/Ids";
import type { GuestLinksInput } from "#domain/Support";

import { Actor, columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { ticketAliases, ticketReplies, tickets } from "./database/schema/index.ts";
import * as GuestKeys from "./GuestKeys.ts";
import { mail } from "./Jobs.ts";
import * as Limits from "./Limits.ts";
import { audit, Office, operation } from "./Operation.ts";
import { namedBy, referenceOf } from "./Support.ts";

/** How often somebody can have links sent to an address, which need not be theirs. */
const requests: Limits.Limit = { limit: 5, window: "1 hour" };
const visits: Limits.Limit = { limit: 30, window: "15 minutes" };

/** How long a link is good that somebody has asked for. */
const lifetime = Duration.days(1);

/** How many links somebody gets at once: those of the tickets in which something was said last. */
const most = 20;

/** Sends new links to whoever has opened tickets without an account. The answer does not tell whether there are any. */
export const sendLinks = Effect.fn("GuestTickets.sendLinks")(function* ({ email, number }: GuestLinksInput) {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["ticket-links", Limits.visitorOf(ip)], visits);
  yield* Limits.allow(["ticket-links", email], requests);
  return yield* operation(
    Effect.gen(function* () {
      const { read } = yield* Database;
      const writer = yield* Writer;
      const { now } = yield* Office;
      const found = yield* read.query.tickets.findMany({
        where: {
          guestEmail: email,
          ...(number === null ? { state: { meaning: { ne: "done" } } } : namedBy({ number })),
        },
        orderBy: { lastReplyAt: "desc", id: "desc" },
        limit: most,
      });
      yield* Effect.forEach(
        found,
        Effect.fnUntraced(function* (ticket) {
          const { id } = ticket;
          const access = { accessKey: yield* GuestKeys.make, accessEndsAt: DateTime.addDuration(now, lifetime) };
          yield* writer.update(tickets).set(access).where(eq(tickets.id, id));
          yield* writer.update(ticketAliases).set({ accessKey: null }).where(eq(ticketAliases.ticketId, id));
          yield* mail({ _tag: "Addresses", customerId: null, to: [email] }, { _tag: "TicketLink", ticketId: id });
          yield* audit({ _tag: "TicketLinkSent", ...referenceOf(ticket) }, null);
        }),
        { discard: true },
      );
    }),
  );
});

/**
 * Gives somebody the tickets that they have opened without an account, once they have one and have shown that the address
 * is theirs. They go to their first account.
 */
export const claim = Effect.fn("GuestTickets.claim")(function* (id: UserId) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const account = yield* read.query.customers.findFirst({
    where: { ownerId: id, owner: { verifiedAt: { isNotNull: true } } },
    orderBy: { id: "asc" },
    columns: { id: true },
    with: { owner: { columns: { email: true } } },
  });
  if (Predicate.isNullish(account?.owner)) return;
  const theirs = yield* read.query.tickets.findMany({
    where: { guestEmail: account.owner.email },
    orderBy: { id: "asc" },
    columns: { id: true, number: true },
  });
  if (!Array.isReadonlyArrayNonEmpty(theirs)) return;
  const ids = Array.map(theirs, Struct.get("id"));
  yield* writer
    .update(ticketReplies)
    .set({ author: "customer" })
    .where(and(inArray(ticketReplies.ticketId, ids), eq(ticketReplies.author, "guest"), isNull(ticketReplies.sender)));
  // They sign in from now on, so that no link lets anybody in.
  yield* writer.update(ticketAliases).set({ accessKey: null }).where(inArray(ticketAliases.ticketId, ids));
  yield* writer
    .update(tickets)
    .set({ customerId: account.id, guestName: null, guestEmail: null, accessKey: null, accessEndsAt: null })
    .where(inArray(tickets.id, ids));
  yield* audit({ _tag: "TicketsClaimed", tickets: Array.map(theirs, Struct.get("number")) }, account.id);
});
