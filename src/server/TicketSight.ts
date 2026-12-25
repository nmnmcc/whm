/** Who may read what a log keeps of a ticket: whoever sees the ticket. */
import { type AnyColumn, inArray, isNotNull } from "drizzle-orm";
import { Effect, Option } from "effect";

import { grants } from "#domain/Permission";

import { Actor } from "./Actor.ts";
import { Database } from "./database/Database.ts";
import { tickets } from "./database/schema/index.ts";
import { self } from "./Staff.ts";
import { isSeen } from "./Support.ts";

/** Whether whoever acts sees the ticket that an entry names. Nothing, if they may look at no ticket. */
export const sight = Effect.gen(function* () {
  const { read } = yield* Database;
  const actor = yield* Actor;
  if (actor._tag === "System") return Option.some((ticketId: AnyColumn) => isNotNull(ticketId));
  const { permissions } = yield* self;
  if (!grants(permissions, "support")) return Option.none();
  const theirs = read
    .select({ id: tickets.id })
    .from(tickets)
    .where(yield* isSeen);
  return Option.some((ticketId: AnyColumn) => inArray(ticketId, theirs));
});
