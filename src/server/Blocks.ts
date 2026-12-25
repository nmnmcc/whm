/**
 * Keeps visitors out by where they come from. Staff put networks on a list,
 * from which nothing is answered. Besides, whoever fails too often to sign in
 * as an administrator cannot do so with a password for a while: nobody else has
 * to notice.
 */
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, pipe, Predicate } from "effect";
import type { IpNetwork } from "effect/net";

import type { BlockInput } from "#domain/Blocks";
import type { BlockId } from "#domain/Ids";
import { isWithin, networkOfVisitor, writtenAs } from "#domain/Network";
import type { Email } from "#domain/Text";

import { Actor, columns } from "./Actor.ts";
import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailStaff } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known, Office, office } from "./Operation.ts";

const { blocks } = tables;

const isOn = (now: DateTime.Utc) => or(isNull(blocks.until), gt(blocks.until, now));

/** The list as staff see it, the latest first. What is over is not in it. */
export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  return yield* read.select().from(blocks).where(isOn(now)).orderBy(desc(blocks.id));
}).pipe(Effect.withSpan("Blocks.list"));

const remembered = remembering<ReadonlyArray<typeof blocks.$inferSelect>>();
const all = remembered("all", Database.use(({ read }) => read.select().from(blocks)).pipe(Effect.orDie));

/** The entries of the list that concern a visitor now. Those that were made after failed tries are of another kind. */
const against = Effect.fnUntraced(function* (ip: string, kind: { readonly isAutomatic: boolean }) {
  const { settings } = yield* office;
  const now = yield* DateTime.now;
  if (isWithin(settings.trustedNetworks, ip)) return [];
  return Array.filter(
    yield* all,
    ({ isAutomatic, network, until }) =>
      isAutomatic === kind.isAutomatic &&
      (until === null || DateTime.isGreaterThan(until, now)) &&
      isWithin([network], ip),
  );
});

/** Whether nothing is answered to a visitor. */
export const isKeptOut = Effect.fn("Blocks.isKeptOut")((ip: string) =>
  Effect.map(against(ip, { isAutomatic: false }), Array.isReadonlyArrayNonEmpty),
);

/** Until when nobody signs in as staff with a password from where a visitor is, if that is so. */
export const closedUntil = Effect.fn("Blocks.closedUntil")((ip: string) =>
  Effect.map(against(ip, { isAutomatic: true }), (found) =>
    pipe(
      Array.map(found, ({ until }) => until),
      Array.filter(Predicate.isNotNull),
      Array.reduce<DateTime.Utc | null, DateTime.Utc>(null, (last, until) =>
        last === null ? until : DateTime.max(last, until),
      ),
    ),
  ),
);

const mayComeFrom = (networks: ReadonlyArray<IpNetwork.IpNetwork>, ip: string): boolean =>
  Array.isReadonlyArrayEmpty(networks) || isWithin(networks, ip);

/** Whether staff get in from where they are, and a program with a key for some networks. If none is named, they do from anywhere. */
export const isStaffPlace = (ip: string, ofKey: ReadonlyArray<IpNetwork.IpNetwork> = []) =>
  Effect.map(office, ({ settings }) => mayComeFrom(settings.staffNetworks, ip) && mayComeFrom(ofKey, ip));

/** Nobody shuts themselves out, as they could not take it back. */
const refuseOwn = Effect.fnUntraced(function* (network: IpNetwork.IpNetwork) {
  const { ip } = columns(yield* Actor);
  return isWithin([network], ip) ? yield* refuse("block_own_address") : undefined;
});

const logged = (_tag: "RecordDeleted" | "RecordSaved", network: IpNetwork.IpNetwork) =>
  audit({ _tag, record: "block", name: writtenAs(network) });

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

/**
 * What closes the way in for staff with a password from where a visitor is: so
 * many failures within that time, for as long. Nothing does if the operator
 * wants that, or trusts the network.
 */
export const pauseFor = Effect.fnUntraced(function* (ip: string) {
  const { settings } = yield* office;
  const { blockStaffAfter: most, blockStaffFor, trustedNetworks } = settings;
  const visitor = networkOfVisitor(ip);
  return Predicate.isNull(most) || Option.isNone(visitor) || isWithin(trustedNetworks, ip)
    ? null
    : { most, network: visitor.value, pause: Duration.minutes(blockStaffFor) };
});

/** Closes it, and tells staff which address was tried last. */
export const shut = Effect.fn("Blocks.shut")(function* (
  network: IpNetwork.IpNetwork,
  email: Email,
  until: DateTime.Utc,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { ip } = columns(yield* Actor);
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
  const name = writtenAs(network);
  yield* audit({ _tag: "VisitorBlocked", network: name }).pipe(Effect.provideService(Actor, { _tag: "Guest", ip }));
  if (lately === 0) yield* mailStaff({ _tag: "StaffVisitorBlocked", network: name, email, until });
});
