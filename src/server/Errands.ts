/**
 * Errands of staff in the accounts of customers. Nobody is there without one: it says as whom they see the account,
 * whether they only look, why, and until when. The customer reads all of it, with what was changed.
 */
import { Array, DateTime, Duration, Effect, Option, Predicate, type Redacted, Schema, String } from "effect";

import type { CustomerSession } from "#domain/Access";
import type { ErrandRequest, OwnErrand, OwnErrands } from "#domain/Errands";
import { NotFound } from "#domain/Errors";
import type { AdminId, ContactId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import { TicketNumber } from "#domain/Support";

import * as Contacts from "./Contacts.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after } from "./database/Search.ts";
import { isToldTo } from "./History.ts";
import { refuse } from "./Ledger.ts";
import { Account, auditAccount, first, known, Office } from "./Operation.ts";
import * as Sessions from "./Sessions.ts";
import { namedBy } from "./Support.ts";

const { errands } = tables;

/** Who gets into the account now, as whom staff can see it. */
const memberOf = Effect.fnUntraced(function* (id: ContactId) {
  const member = Array.findFirst(yield* Contacts.list, (contact) => contact.id === id && contact.state === "member");
  return yield* Effect.mapError(Effect.fromOption(member), () => new NotFound());
});

/** The ticket of the account that a reason names. */
const ticketIn = Effect.fnUntraced(function* (reason: string) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const number = Schema.decodeOption(TicketNumber)(String.toUpperCase(reason));
  if (Option.isNone(number)) return undefined;
  return yield* read.query.tickets.findFirst({
    where: { ...namedBy({ number: number.value }), customerId: customer.id },
    columns: { id: true },
  });
});

/** How many of the changes of an errand are named. */
const named = 10;

/** Lets an administrator into the account, who asks for it where they are signed in. Answers the token of the session. */
export const begin = Effect.fn("Errands.begin")(function* (
  { as, mayChange, minutes, reason }: ErrandRequest,
  adminId: AdminId,
  here: Redacted.Redacted,
) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now } = yield* Office;
  // Nobody is signed in to an account that is closed.
  if (customer.status === "closed") return yield* refuse("account_closed");
  const { name } = Predicate.isNull(as)
    ? yield* known(read.query.users.findFirst({ where: { id: customer.ownerId }, columns: { name: true } }))
    : yield* memberOf(as);
  const errand = yield* known(
    first(
      writer
        .insert(errands)
        .values({
          customerId: customer.id,
          adminId,
          asOwner: Predicate.isNull(as),
          contactId: as,
          mayChange,
          reason,
          ticketId: (yield* ticketIn(reason))?.id,
          createdAt: now,
          seenAt: now,
        })
        .returning(),
    ),
  );
  yield* auditAccount({ _tag: "ErrandBegun", as: name ?? "", mayChange, minutes, reason });
  return yield* Sessions.beginErrand(errand, DateTime.addDuration(now, Duration.minutes(minutes)), here);
});

/** The errands in the account, the latest first, with what was changed as far as whoever asks may see it. */
export const ofAccount = Effect.fn("Errands.ofAccount")(function* (session: CustomerSession, { before }: OwnErrands) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const isTold = isToldTo(session);
  const found = yield* read.query.errands.findMany({
    where: { id: after(before), customerId: customer.id },
    columns: { id: true, mayChange: true, reason: true, createdAt: true, seenAt: true },
    with: {
      admin: { columns: { name: true } },
      ticket: { columns: { number: true } },
      activities: { columns: { id: true, activity: true }, orderBy: { id: "asc" } },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ activities, admin, ticket, ...errand }): OwnErrand => {
      const told = Array.flatMap(activities, ({ activity, id }) => (isTold(activity) ? [{ id, activity }] : []));
      const changes = Array.take(told, named);
      return {
        ...errand,
        staff: admin.name,
        ticket: ticket?.number ?? null,
        changes,
        others: activities.length - changes.length,
      };
    }),
  );
});
