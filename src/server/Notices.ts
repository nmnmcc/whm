/** What an administrator is told, wherever they are. */
import { and, asc, desc, eq, gt, inArray, not, sql } from "drizzle-orm";
import { Array, DateTime, Effect, HashMap, Option, Order, pipe, Struct } from "effect";

import { EventName, needsOfEvent } from "#domain/Hooks";
import { beginningOf } from "#domain/Markdown";
import type { Watchable } from "#domain/Matter";
import type { MentionPlace } from "#domain/Mentions";
import type { Notice, Reading } from "#domain/Notices";
import { covers, grants } from "#domain/Permission";

import * as DailyHistory from "./DailyHistory.ts";
import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Logs from "./Logs.ts";
import { asked, first, Office } from "./Operation.ts";
import * as Projects from "./Projects.ts";
import { ofName } from "./Reference.ts";
import { newer } from "./Releases.ts";
import * as Search from "./Search.ts";
import { self } from "./Staff.ts";
import * as Support from "./Support.ts";

const { activities, admins, letIns, projectWatchers, roles, signIns, ticketWatchers, todos, watches } = tables;

/** Whoever does not deal with so many of a kind has no use for more of them. */
const most = 50;

/** From when on something is told: until they have read it, and two weeks at least. The clock is that of the database. */
const toldSince = sql`least(${admins.readUntil}, now() - interval '2 weeks')`.mapWith(admins.readUntil);

/** From when on something is told, and what that is if they have not read it yet. */
interface Told {
  readonly since: DateTime.Utc;
  readonly at: (createdAt: DateTime.Utc) => Pick<Notice, "createdAt" | "isUnread">;
}

/** As much of what was written as fits into a few lines. */
const glimpse = (text: string) => beginningOf(text, 200);

const written = { columns: { message: true }, with: { admin: { columns: { name: true } } } } as const;

/** Where the one who asks was named, as far as they may still see what it is about. */
const mentions = Effect.fnUntraced(function* ({ at, since }: Told) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const who = yield* self;
  const colleague = yield* Support.colleague;
  const found = yield* read.query.mentions.findMany({
    where: {
      adminId: who.id,
      RAW: ({ id }) => sql`uuid_extract_timestamp(${id}) > ${sql.param(since, activities.createdAt)}`,
      OR: [
        // Each says which kind it is about, as nothing is said of the tickets and projects of somebody who sees all of them.
        ...(grants(who.permissions, "support")
          ? [{ replyId: { isNotNull: true }, reply: { ticket: Support.seenBy(colleague) } } as const]
          : []),
        ...(settings.projects && grants(who.permissions, "projects")
          ? [{ messageId: { isNotNull: true }, message: { project: Projects.seenBy(who) } } as const]
          : []),
        ...(grants(who.permissions, "customers") ? [{ noteId: { isNotNull: true } } as const] : []),
        // Without any of these they see none, and without any condition they would see all.
        { RAW: () => sql`false` },
      ],
    },
    columns: { id: true },
    extras: {
      // Somebody can be named in what was written long before.
      createdAt: ({ id }) => sql`uuid_extract_timestamp(${id})`.mapWith(activities.createdAt),
    },
    with: {
      reply: {
        ...written,
        with: { ...written.with, ticket: { columns: { id: true, number: true, subject: true } } },
      },
      message: { ...written, with: { ...written.with, project: { columns: { id: true, title: true } } } },
      note: { columns: { text: true }, with: { ...written.with, customer: ofName } },
    },
    orderBy: { id: "desc" },
    limit: most,
  });
  return Array.flatMap(found, ({ createdAt, id, message, note, reply }): ReadonlyArray<Notice> => {
    const told = (place: MentionPlace, author: { readonly name: string } | null, text: string) => [
      { _tag: "Mention" as const, id, place, author: author?.name ?? null, text: glimpse(text), ...at(createdAt) },
    ];
    if (reply !== null) return told({ _tag: "Ticket", ...reply.ticket }, reply.admin, reply.message);
    if (message !== null) return told({ _tag: "Project", ...message.project }, message.admin, message.message);
    return note === null ? [] : told({ _tag: "Customer", customer: note.customer }, note.admin, note.text);
  });
});

/** What others did to the records that the one who asks watches, as far as they may see both. */
const news = Effect.fnUntraced(function* ({ at, since }: Told) {
  const { read } = yield* Database;
  const { id: adminId, permissions } = yield* self;
  const colleague = yield* Support.colleague;
  const watched = sql`(
    select ${watches.about} as about, ${watches.since} as since from ${watches} where ${eq(watches.adminId, adminId)}
    union all select jsonb_build_object('_tag', 'Ticket', 'id', ${ticketWatchers.ticketId}), ${ticketWatchers.since}
      from ${ticketWatchers} where ${eq(ticketWatchers.adminId, adminId)}
    union all select jsonb_build_object('_tag', 'Project', 'id', ${projectWatchers.projectId}), ${projectWatchers.since}
      from ${projectWatchers} where ${eq(projectWatchers.adminId, adminId)}
  ) as watched`;
  const isCustomer = sql`watched.about ->> '_tag' = 'Customer'`;
  const found = yield* (
    read
      .select({ id: activities.id, about: sql`watched.about`.mapWith(todos.about) })
      .from(activities)
      .innerJoin(
        watched,
        sql`${activities.names} ? (watched.about ->> 'id')
        or ${isCustomer} and ${activities.customerId} = (watched.about ->> 'id')::uuid`,
      )
      .where(
        and(
          gt(activities.createdAt, since),
          sql`${activities.createdAt} > watched.since`,
          not(Support.isOwnDoing(colleague, activities)),
          inArray(
            sql`${activities.activity} ->> '_tag'`,
            Array.filter(EventName.literals, (event) => grants(permissions, needsOfEvent[event])),
          ),
        ),
      )
      // Whoever watches a customer and something that they have is told of that, and not twice.
      .orderBy(desc(activities.id), asc(isCustomer))
      .limit(most)
  );
  const once = Array.dedupeWith(found, (one, other) => one.id === other.id);
  const records = yield* Search.shownAll(Array.flatMap(once, ({ about }) => (about === null ? [] : [about])));
  const entries = yield* Logs.some(Array.map(once, Struct.get("id")));
  return Array.flatMap(entries, ({ activity, actor, createdAt, id, name, program }): ReadonlyArray<Notice> =>
    pipe(
      Array.findFirst(once, (one) => one.id === id),
      Option.flatMap(({ about }) => (about === null ? Option.none() : HashMap.get(records, about.id))),
      Option.map((record) => ({
        _tag: "Watched" as const,
        id,
        record,
        activity,
        actor,
        name,
        program,
        ...at(createdAt),
      })),
      Option.toArray,
    ),
  );
});

/** The colleagues who have lost the second step and wait, for whoever may let them in. */
const lettingIn = Effect.fnUntraced(function* ({ at }: Told) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const { permissions } = yield* self;
  if (!grants(permissions, "admins.change")) return [];
  const { createdAt, expiresAt, id, isLetIn } = letIns;
  const waiting = yield* read
    .select({ id, createdAt, admin: { id: admins.id, name: admins.name }, theirs: roles.permissions })
    .from(letIns)
    .innerJoin(signIns, eq(signIns.digest, letIns.signIn))
    .innerJoin(admins, eq(admins.id, signIns.adminId))
    .innerJoin(roles, eq(roles.id, admins.roleId))
    .where(and(gt(expiresAt, now), eq(isLetIn, false)));
  // Nothing in the database changes when one of them has waited for too long.
  if (Array.isReadonlyArrayNonEmpty(waiting)) yield* beyond;
  return Array.flatMap(waiting, ({ admin, createdAt: since, id: letIn, theirs }): ReadonlyArray<Notice> =>
    covers(permissions, theirs) ? [{ _tag: "LettingIn", id: letIn, admin, ...at(since) }] : [],
  );
});

/** How the daily work went, for whoever may read the logs. */
const dailyWork = Effect.fnUntraced(function* ({ at, since }: Told) {
  return Array.map(yield* DailyHistory.ended(since), ({ endedAt, run, took }): Notice => ({
    _tag: "DailyWork",
    run,
    took,
    ...at(endedAt),
  }));
});

const latestFirst = Order.mapInput(Order.flip(DateTime.Order), ({ createdAt }: Notice) => createdAt);

/** All that the one who asks is told, the latest first: what they have not read yet, and what is not old. */
export const all = Effect.gen(function* () {
  const { read } = yield* Database;
  const { id, permissions } = yield* self;
  const { readRelease, readUntil, since } = yield* asked(
    first(
      read
        .select({ readUntil: admins.readUntil, readRelease: admins.readRelease, since: toldSince })
        .from(admins)
        .where(eq(admins.id, id)),
    ),
  );
  const told: Told = {
    since,
    at: (createdAt) => ({ createdAt, isUnread: DateTime.isGreaterThan(createdAt, readUntil) }),
  };
  const release = grants(permissions, "all") ? yield* newer : null;
  const parts = yield* Effect.all(
    [mentions(told), news(told), lettingIn(told), grants(permissions, "logs") ? dailyWork(told) : Effect.succeed([])],
    { concurrency: 4 },
  );
  const released: ReadonlyArray<Notice> =
    release === null
      ? []
      : [{ _tag: "Release", release, createdAt: release.publishedAt, isUnread: release.version !== readRelease }];
  return Array.sort([...released, ...Array.flatten(parts)], latestFirst);
}).pipe(Effect.withSpan("Notices.all"));

/** Keeps up to where they have read. It never goes back, and never ahead to what nobody can have read yet. */
export const settle = Effect.fn("Notices.settle")(function* ({ release, until }: Reading) {
  const writer = yield* Writer;
  const { id } = yield* self;
  yield* writer
    .update(admins)
    .set({
      readUntil: sql`greatest(${admins.readUntil}, least(${sql.param(until, admins.readUntil)}, now()))`,
      ...(release === null ? {} : { readRelease: release }),
    })
    .where(eq(admins.id, id));
});

/** What the one who asks watches besides tickets and projects. */
export const watched = Effect.gen(function* () {
  const { read } = yield* Database;
  const { id } = yield* self;
  const found = yield* read.select({ about: watches.about }).from(watches).where(eq(watches.adminId, id));
  return Array.map(found, Struct.get("about"));
}).pipe(Effect.withSpan("Notices.watched"));

/** Says whether the one who asks is told of what others do to a record. That is nobody else's business. */
export const watch = Effect.fn("Notices.watch")(function* (about: Watchable, isOn: boolean) {
  const writer = yield* Writer;
  const { id: adminId } = yield* self;
  if (!isOn) {
    yield* writer
      .delete(watches)
      .where(and(eq(watches.adminId, adminId), sql`${watches.about} ->> 'id' = ${about.id}`));
    return;
  }
  yield* Search.see(about);
  yield* writer.insert(watches).values({ adminId, about }).onConflictDoNothing();
});
