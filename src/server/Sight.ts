/** Who may read what a log keeps of a ticket or a project: whoever sees the ticket or the project. */
import { type AnyColumn, inArray, isNotNull, type SQL } from "drizzle-orm";
import { Effect, Option } from "effect";

import { grants, type Permission } from "#domain/Permission";

import { Actor } from "./Actor.ts";
import { Database } from "./database/Database.ts";
import { projects, tickets } from "./database/schema/index.ts";
import * as Projects from "./Projects.ts";
import { self } from "./Staff.ts";
import * as Support from "./Support.ts";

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
    const { permissions } = yield* self;
    if (!grants(permissions, needed)) return Option.none();
    const theirs = read
      .select({ id: table.id })
      .from(table)
      .where(yield* isSeen);
    return Option.some((id: AnyColumn) => inArray(id, theirs));
  });

export const ofTickets = sightOf(tickets, "support", Support.isSeen);
export const ofProjects = sightOf(projects, "projects", Projects.isSeen);
