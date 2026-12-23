/**
 * Keeps visitors out by where they come from. Staff put networks on a list,
 * from which nothing is answered. Besides, whoever fails too often to sign in
 * as an administrator cannot do so for a while: nobody else has to notice.
 */
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, pipe, Predicate } from "effect";
import { IpNetwork } from "effect/net";

import type { BlockInput } from "#domain/Blocks";
import type { BlockId } from "#domain/Ids";
import { isWithin, networkOfVisitor } from "#domain/Network";

import { Actor, columns } from "./Actor.ts";
import { Arrival } from "./Arrivals.ts";
import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailStaff } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import type { Login } from "./Logins.ts";
import { asked, audit, auditPerson, first, known, Office, office } from "./Operation.ts";

const { activities, blocks } = tables;

const isOn = (now: DateTime.Utc) => or(isNull(blocks.until), gt(blocks.until, now));

/** The list as staff see it, the latest first. What is over is not in it. */
export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  return yield* read.select().from(blocks).where(isOn(now)).orderBy(desc(blocks.id));
}).pipe(Effect.withSpan("Blocks.list"));

const remembered = remembering<ReadonlyArray<typeof blocks.$inferSelect>>();
const all = remembered("all", Database.use(({ read }) => read.select().from(blocks)).pipe(Effect.orDie));

/** Whether a visitor is kept out: from everything, or, if they want to sign in as staff, from that. */
export const isKeptOut = Effect.fn("Blocks.isKeptOut")(function* (ip: string, from: "everything" | "signing in") {
  const { settings } = yield* office;
  const now = yield* DateTime.now;
  const found = pipe(
    yield* all,
    Array.filter(
      ({ isAutomatic, until }) =>
        isAutomatic === (from === "signing in") && (until === null || DateTime.isGreaterThan(until, now)),
    ),
    Array.map(({ network }) => network),
  );
  return isWithin(found, ip) && !isWithin(settings.trustedNetworks, ip);
});

/** Whether staff and their programs get in from where they are. If no network is named, they do from anywhere. */
export const isStaffPlace = (ip: string) =>
  Effect.map(
    office,
    ({ settings: { staffNetworks } }) => Array.isReadonlyArrayEmpty(staffNetworks) || isWithin(staffNetworks, ip),
  );

/** Nobody shuts themselves out, as they could not take it back. */
const refuseOwn = Effect.fnUntraced(function* (network: IpNetwork.IpNetwork) {
  const { ip } = columns(yield* Actor);
  return isWithin([network], ip) ? yield* refuse("block_own_address") : undefined;
});

const logged = (_tag: "RecordDeleted" | "RecordSaved", network: IpNetwork.IpNetwork) =>
  audit({ _tag, record: "block", name: IpNetwork.format(network) });

export const add = Effect.fn("Blocks.add")(function* (input: BlockInput) {
  yield* refuseOwn(input.network);
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(blocks)
        .values({ ...input, isAutomatic: false })
        .returning({ id: blocks.id }),
    ),
  );
  yield* logged("RecordSaved", input.network);
  return id;
});

/** Changes one. If it was made after failed tries, it keeps from everything from now on. */
export const edit = Effect.fn("Blocks.edit")(function* (id: BlockId, input: BlockInput) {
  yield* refuseOwn(input.network);
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .update(blocks)
        .set({ ...input, isAutomatic: false })
        .where(eq(blocks.id, id))
        .returning({ id: blocks.id }),
    ),
  );
  yield* logged("RecordSaved", input.network);
});

export const remove = Effect.fn("Blocks.remove")(function* (id: BlockId) {
  const writer = yield* Writer;
  const { network } = yield* asked(
    first(writer.delete(blocks).where(eq(blocks.id, id)).returning({ network: blocks.network })),
  );
  yield* logged("RecordDeleted", network);
});

/** How often somebody has failed lately to sign in as staff from a network, since they last did it there. */
const failuresFrom = Effect.fnUntraced(function* (network: IpNetwork.IpNetwork, since: DateTime.Utc) {
  const writer = yield* Writer;
  const tag = sql<string>`${activities.activity} ->> '_tag'`;
  const tries = yield* writer
    .select({ tag, ip: activities.ip })
    .from(activities)
    .where(
      and(gt(activities.createdAt, since), eq(activities.actor, "admin"), inArray(tag, ["SignInFailed", "SignedIn"])),
    )
    .orderBy(desc(activities.id));
  return pipe(
    tries,
    Array.filter(({ ip }) => isWithin([network], ip)),
    Array.takeWhile(({ tag: what }) => what === "SignInFailed"),
    Array.length,
  );
});

/** Writes down that somebody has failed to sign in, and what follows from that for where they come from. */
export const noteFailure = Effect.fn("Blocks.noteFailure")(function* ({ email, person }: Login) {
  yield* auditPerson(person, { _tag: "SignInFailed", device: (yield* Arrival).device });
  if (person._tag === "User") return;
  const { now, settings } = yield* Office;
  const { ip } = columns(yield* Actor);
  const { blockStaffAfter: most, blockStaffFor, trustedNetworks } = settings;
  const visitor = networkOfVisitor(ip);
  if (Predicate.isNull(most) || Option.isNone(visitor) || isWithin(trustedNetworks, ip)) return;
  const network = visitor.value;
  const pause = Duration.minutes(blockStaffFor);
  if ((yield* failuresFrom(network, DateTime.subtractDuration(now, pause))) < most) return;

  const writer = yield* Writer;
  const until = DateTime.addDuration(now, pause);
  // An attack from many places does not fill anyone's mailbox: the list has the others.
  const lately = yield* writer.$count(
    blocks,
    and(eq(blocks.isAutomatic, true), gt(blocks.createdAt, DateTime.subtract(now, { hours: 1 }))),
  );
  yield* writer
    .insert(blocks)
    .values({ network, reason: "", until, isAutomatic: true, createdAt: now })
    .onConflictDoUpdate({
      target: blocks.network,
      set: { until, createdAt: now },
      setWhere: eq(blocks.isAutomatic, true),
    });
  const name = IpNetwork.format(network);
  yield* audit({ _tag: "VisitorBlocked", network: name }).pipe(Effect.provideService(Actor, { _tag: "Guest", ip }));
  if (lately === 0) yield* mailStaff({ _tag: "StaffVisitorBlocked", network: name, email, until });
});
