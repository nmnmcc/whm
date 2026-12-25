/** Who may read what the logs keep of the mails that went out and came in: whoever may see what they tell of. */
import { and, type AnyColumn, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { Array, Effect, Option } from "effect";

import { kinds, MessageName, needsOfMail, type Purpose, Topic } from "#domain/Message";
import type { Permission } from "#domain/Permission";

import { Actor } from "./Actor.ts";
import { Database } from "./database/Database.ts";
import { projects, tickets } from "./database/schema/index.ts";
import * as Projects from "./Projects.ts";
import { permitted } from "./Staff.ts";
import * as Support from "./Support.ts";

/** Which tickets whoever acts sees, as a condition on their table. Nothing is said if these are all. */
export const ticketsSeen = Effect.flatMap(Actor, ({ _tag }) => (_tag === "System" ? Effect.undefined : Support.isSeen));

/** Whether whoever acts sees the record that an entry names. Nothing, if they may look at none of its kind. */
const sightOf = <E, R>(
  table: typeof projects | typeof tickets,
  needed: Permission,
  isSeen: Effect.Effect<SQL | undefined, E, R>,
) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const actor = yield* Actor;
    if (actor._tag === "System") return Option.some((id: AnyColumn) => isNotNull(id));
    const may = yield* permitted;
    if (!may(needed)) return Option.none();
    const theirs = read
      .select({ id: table.id })
      .from(table)
      .where(yield* isSeen);
    return Option.some((id: AnyColumn) => inArray(id, theirs));
  });

const ofTickets = sightOf(tickets, "support", Support.isSeen);
const ofProjects = sightOf(projects, "projects", Projects.isSeen);

/** What a log says of a mail that went out. */
type Sent = Readonly<Record<"kind" | "message" | "projectId" | "ticketId", AnyColumn>>;

/** The mails that whoever acts may read: of a ticket or a project those of whoever sees that one, and others by what they tell of. */
export const ofMails = Effect.gen(function* () {
  const may = yield* permitted;
  const inTickets = yield* ofTickets;
  const inProjects = yield* ofProjects;
  const mayRead = (purpose: Purpose) => may(needsOfMail[purpose]);
  const messages = Array.filter(MessageName.literals, (name) => name !== "Custom" && mayRead(name));
  // What staff have written themselves is known by its kind. That about a project belongs to the project.
  const written = Array.flatMap(Topic.literals, (topic) =>
    topic !== "Project" && mayRead(topic) ? [kinds[topic]] : [],
  );
  return ({ kind, message, projectId, ticketId }: Sent): SQL | undefined =>
    or(
      ...Array.map(Option.toArray(inTickets), (isSeen) => isSeen(ticketId)),
      ...Array.map(Option.toArray(inProjects), (isSeen) => isSeen(projectId)),
      and(
        isNull(ticketId),
        isNull(projectId),
        or(inArray(message, messages), and(eq(message, "Custom"), inArray(kind, written))),
      ),
    );
});

/** What a log says of a mail that came in. */
type Arrived = Readonly<Record<"departmentId" | "ticketId", AnyColumn>>;

/** The mails to departments that whoever acts may read: those of tickets that they see, and those in none to their departments. */
export const ofArrivals = Effect.gen(function* () {
  const actor = yield* Actor;
  if (actor._tag === "System") return () => undefined;
  const inTickets = yield* ofTickets;
  if (Option.isNone(inTickets)) return () => sql`false`;
  const { departmentIds } = yield* Support.colleague;
  return ({ departmentId, ticketId }: Arrived): SQL | undefined =>
    or(
      inTickets.value(ticketId),
      and(
        isNull(ticketId),
        Array.isReadonlyArrayEmpty(departmentIds) ? undefined : inArray(departmentId, departmentIds),
      ),
    );
});
