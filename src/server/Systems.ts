/** The systems that wsctl depends on: what takes connections at the servers, their panels, and every other connection. */
import { and, desc, eq, gte, type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { Array, DateTime, Effect, Number, Option, Struct } from "effect";

import type { ServerId } from "#domain/Ids";
import { type Slot, slotAt, slotMillis, slotsShown, type SystemView } from "#domain/Systems";

import * as Connections from "./Connections.ts";
import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Office } from "./Operation.ts";

const { moduleLogs, servers, serverSoundings } = tables;

const slotOf = (createdAt: AnyPgColumn): SQL<number> =>
  sql<number>`floor(extract(epoch from ${createdAt}) * 1000 / ${sql.raw(`${slotMillis}`)})::int`;

/** What was asked of the panel of each server since a moment, and what the last answer was. */
const panels = Effect.fnUntraced(function* (from: DateTime.Utc) {
  const { read } = yield* Database;
  const isAbout = and(
    eq(servers.module, moduleLogs.module),
    sql`${moduleLogs.names} ? ${servers.id}::text`,
    gte(moduleLogs.createdAt, from),
  );
  const stretch = slotOf(moduleLogs.createdAt).as("stretch");
  const calls = yield* read
    .select({
      of: servers.id,
      when: stretch,
      worked: Connections.often(sql`not ${Connections.isUnanswered}`),
      failed: Connections.often(Connections.isUnanswered),
    })
    .from(moduleLogs)
    .innerJoin(servers, isAbout)
    .groupBy(servers.id, stretch);
  const latest = yield* read
    .selectDistinctOn([servers.id], {
      of: servers.id,
      at: moduleLogs.createdAt,
      took: moduleLogs.took,
      response: moduleLogs.response,
      isUnanswered: sql<boolean>`${Connections.isUnanswered}`,
    })
    .from(moduleLogs)
    .innerJoin(servers, isAbout)
    .orderBy(servers.id, desc(moduleLogs.id));
  return (id: ServerId) => ({
    calls: Array.filter(calls, ({ of }) => of === id),
    last: Array.findFirst(latest, ({ of }) => of === id),
  });
});

const soundings = Effect.fnUntraced(function* (first: number) {
  const { read } = yield* Database;
  return yield* read
    .select()
    .from(serverSoundings)
    .where(gte(serverSoundings.slot, first))
    .orderBy(serverSoundings.slot);
});

interface Stretch {
  readonly when: number;
  readonly worked: number;
  readonly failed: number;
}

/** How the day went that begins with a half hour. */
const dayOf = (first: number, went: ReadonlyArray<Stretch>): Pick<SystemView, "asked" | "missed" | "slots"> => {
  const missed = Number.sumAll(Array.map(went, Struct.get("failed")));
  return {
    slots: Array.makeBy(slotsShown, (index): Slot => {
      const then = Array.filter(went, ({ when }) => when === first + index);
      if (Array.some(then, ({ failed }) => failed > 0)) return "silent";
      return Array.some(then, ({ worked }) => worked > 0) ? "answered" : "unasked";
    }),
    asked: missed + Number.sumAll(Array.map(went, Struct.get("worked"))),
    missed,
  };
};

/** The half hour with which the day begins that is shown, and its moment. */
const begin = Effect.map(Office, ({ now }) => {
  const first = slotAt(now) + 1 - slotsShown;
  return { first, from: DateTime.makeUnsafe(first * slotMillis) };
});

const atServers = Effect.fnUntraced(function* (where: { readonly id?: ServerId }) {
  // The hours that are shown go on by themselves, and what is written of the servers every minute is not among what
  // `Changes` knows of.
  yield* beyond;
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { first, from } = yield* begin;
  const panelOf = yield* panels(from);
  const sounded = yield* soundings(first);
  const found = yield* read.query.servers.findMany({
    where,
    columns: { id: true, name: true, module: true },
    with: { answers: { orderBy: { check: "asc" } } },
    orderBy: { name: "asc" },
  });
  return Array.flatMap(found, ({ answers, id, module, name }): ReadonlyArray<SystemView> => {
    const { calls, last } = panelOf(id);
    const { answered, state, trouble } = Option.match(last, {
      onNone: () => ({ answered: null, state: null, trouble: null }),
      onSome: ({ at, isUnanswered, response, took }) => ({
        answered: { at, took },
        state: isUnanswered ? ("failing" as const) : ("good" as const),
        trouble: isUnanswered ? response : null,
      }),
    });
    const checks = settings.watchServers ? answers : [];
    return [
      {
        what: { _tag: "Panel", id, name, module },
        state,
        trouble,
        secretEndsOn: null,
        answered,
        ...dayOf(first, calls),
      },
      ...Array.map(checks, ({ check, isAnswering }): SystemView => {
        const own = Array.filter(sounded, (one) => one.serverId === id && one.check === check);
        return {
          what: { _tag: "Server", id, name, check },
          state: isAnswering === null ? null : isAnswering ? "good" : "failing",
          trouble: null,
          secretEndsOn: null,
          answered: Option.getOrNull(Option.map(Array.last(own), ({ at, took }) => ({ at, took }))),
          ...dayOf(
            first,
            Array.map(own, ({ answered: worked, missed: failed, slot: when }) => ({ when, worked, failed })),
          ),
        };
      }),
    ];
  });
});

/** The panel of a server, and what else takes connections there. */
export const ofServer = Effect.fn("Systems.ofServer")((id: ServerId) => atServers({ id }));

/** All that are in use, the servers first. */
export const list = Effect.gen(function* () {
  const { first, from } = yield* begin;
  const wentFor = yield* Connections.happened(from, slotOf);
  const connections = Array.flatMap(yield* Connections.standing, ({ answered, secretEndsOn, state, trouble, what }) =>
    // Applications need wsctl, and not the other way round.
    state === "off" || what._tag === "Application"
      ? []
      : [{ what, state, trouble, secretEndsOn, answered, ...dayOf(first, wentFor(what)) } satisfies SystemView],
  );
  return [...(yield* atServers({})), ...connections];
}).pipe(Effect.withSpan("Systems.list"));
