/**
 * Keeps visitors out by where they come from, or by where they get their mail. Staff say from what: from everything, or
 * only from making accounts or signing in. Besides, whoever fails too often to sign in as an administrator cannot do so
 * with a password for a while: nobody else has to notice. What staff trust is never kept out.
 */
import { and, desc, eq, getTableColumns, gt, isNull, or, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Order, pipe, Predicate, String, Struct } from "effect";
import { IpNetwork } from "effect/net";

import {
  BlockedArea,
  type BlockedSubject,
  type BlockInput,
  type BlockTrial,
  type BlockView,
  type SignedInFrom,
  toldDays,
  type TriedAddress,
  type TrustedNetworkInput,
} from "#domain/Blocks";
import type { BlockId, CustomerId, TrustedNetworkId } from "#domain/Ids";
import { isWithin, networkOfVisitor, writtenAs } from "#domain/Network";
import type { Email } from "#domain/Text";

import { Actor, actingAdmin, asCustomer, columns } from "./Actor.ts";
import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailStaff } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { asked, audit, first, known, Office, office } from "./Operation.ts";
import { Tallies } from "./Tallies.ts";

const { activities, admins, blockDays, blocks, customerGroups, customers, trustedNetworks } = tables;

type Stored = typeof blocks.$inferSelect;

const subjectOf = ({ areas, domain, network }: Pick<Stored, "areas" | "domain" | "network">): BlockedSubject | null => {
  if (domain !== null) return { _tag: "MailDomain", at: domain };
  return network === null || areas === null ? null : { _tag: "Network", at: network, areas };
};

const columnsOf = (subject: BlockedSubject) =>
  subject._tag === "Network"
    ? { network: subject.at, areas: subject.areas, domain: null }
    : { network: null, areas: null, domain: subject.at };

const nameOf = (subject: BlockedSubject): string => (subject._tag === "Network" ? writtenAs(subject.at) : subject.at);

const isOn = (now: DateTime.Utc) => or(isNull(blocks.until), gt(blocks.until, now));

/** The list as staff see it, the latest first. What is over is not in it. */
export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const turned = read
    .select({
      blockId: blockDays.blockId,
      hits: sql<number>`sum(${blockDays.hits})::integer`.as("turned_hits"),
      lastHitAt: sql<DateTime.Utc>`max(${blockDays.lastAt})`.mapWith(blockDays.lastAt).as("turned_last"),
    })
    .from(blockDays)
    .groupBy(blockDays.blockId)
    .as("turned");
  const found = yield* read
    .select({ ...getTableColumns(blocks), by: admins.name, hits: turned.hits, lastHitAt: turned.lastHitAt })
    .from(blocks)
    .leftJoin(admins, eq(admins.id, blocks.adminId))
    .leftJoin(turned, eq(turned.blockId, blocks.id))
    .where(isOn(now))
    .orderBy(desc(blocks.id));
  return Array.flatMap(found, ({ hits, ...block }): ReadonlyArray<BlockView> => {
    const subject = subjectOf(block);
    const shown = Struct.pick(block, ["by", "createdAt", "id", "isAutomatic", "lastHitAt", "reason", "until"]);
    return subject === null ? [] : [{ ...shown, subject, hits: hits ?? 0 }];
  });
}).pipe(Effect.withSpan("Blocks.list"));

const remembered = remembering<ReadonlyArray<Stored>>();
const all = remembered("all", Database.use(({ read }) => read.select().from(blocks)).pipe(Effect.orDie));

const trusted = remembering<ReadonlyArray<IpNetwork.IpNetwork>>()(
  "trusted",
  Database.use(({ read }) =>
    Effect.map(
      read.select({ network: trustedNetworks.network }).from(trustedNetworks),
      Array.map(Struct.get("network")),
    ),
  ).pipe(Effect.orDie),
);

/** The blocks that hold now. */
const standing = Effect.gen(function* () {
  const now = yield* DateTime.now;
  return Array.filter(yield* all, ({ until }) => until === null || DateTime.isGreaterThan(until, now));
});

/** Those of them that concern a visitor. Whoever is trusted is concerned by none. */
const against = Effect.fnUntraced(function* (ip: string, isMeant: (block: Stored) => boolean) {
  if (isWithin(yield* trusted, ip)) return [];
  return Array.filter(
    yield* standing,
    (block) => isMeant(block) && block.network !== null && isWithin([block.network], ip),
  );
});

/** What staff closed to a network. What wsctl closed by itself keeps out passwords only, and stands apart. */
const closing =
  (area: BlockedArea) =>
  ({ areas, isAutomatic }: Stored): boolean =>
    !isAutomatic && areas !== null && Array.contains(areas, area);

/** Counts that a block has turned somebody away. */
export const turnAway = ({ id }: Pick<Stored, "id">) => Tallies.use(({ hit }) => hit(id));

/** The block because of which nothing at all is answered to a visitor, if there is one. */
export const isKeptOut = Effect.fn("Blocks.isKeptOut")((ip: string) =>
  Effect.map(against(ip, closing("everything")), Array.head),
);

/** Refuses whoever comes from where something is closed. That nothing is answered at all is seen to at the door. */
export const admit = Effect.fn("Blocks.admit")(function* (area: Exclude<BlockedArea, "everything">) {
  const { ip } = columns(yield* Actor);
  const [block] = yield* against(ip, closing(area));
  if (block === undefined) return undefined;
  yield* turnAway(block);
  return yield* refuse("network_blocked");
});

/** Lets an order through, unless orders are closed to where the customer is, or there were too many. */
export const admitOrder = Effect.fnUntraced(function* (customerId: CustomerId) {
  if (asCustomer(yield* Actor)) yield* admit("accounts");
  yield* Limits.allowOrder(customerId);
});

/** Whether a domain is another one, or below it. */
const isBelow = (domain: string, other: string): boolean => domain === other || String.endsWith(`.${other}`)(domain);

const domainOf = (address: string): string => String.replace(/^.*@/u, "")(address);

/** Refuses an address for mails at a domain with which nobody makes an account. */
export const admitMail = Effect.fn("Blocks.admitMail")(function* (email: Email) {
  const block = Array.findFirst(yield* standing, ({ domain }) => domain !== null && isBelow(domainOf(email), domain));
  if (Option.isNone(block)) return undefined;
  yield* turnAway(block.value);
  return yield* refuse("email_domain_refused");
});

/** Until when nobody signs in as staff with a password from where a visitor is, if that is so. */
export const closedUntil = Effect.fn("Blocks.closedUntil")(function* (ip: string) {
  const found = yield* against(ip, Struct.get("isAutomatic"));
  yield* Effect.forEach(found, turnAway, { discard: true });
  return pipe(
    Array.map(found, ({ until }) => until),
    Array.filter(Predicate.isNotNull),
    Array.reduce<DateTime.Utc | null, DateTime.Utc>(null, (last, until) =>
      last === null ? until : DateTime.max(last, until),
    ),
  );
});

const mayComeFrom = (networks: ReadonlyArray<IpNetwork.IpNetwork>, ip: string): boolean =>
  Array.isReadonlyArrayEmpty(networks) || isWithin(networks, ip);

/** Whether staff get in from where they are, and a program with a key for some networks. If none is named, they do from anywhere. */
export const isStaffPlace = (ip: string, ofKey: ReadonlyArray<IpNetwork.IpNetwork> = []) =>
  Effect.map(office, ({ settings }) => mayComeFrom(settings.staffNetworks, ip) && mayComeFrom(ofKey, ip));

/** Nobody shuts themselves out, as they could not take it back. */
const refuseOwn = Effect.fnUntraced(function* (subject: BlockedSubject) {
  const { ip } = columns(yield* Actor);
  return subject._tag === "Network" && isWithin([subject.at], ip) ? yield* refuse("block_own_address") : undefined;
});

const logged = (_tag: "RecordDeleted" | "RecordSaved", record: "block" | "trustedNetwork", name: string) =>
  audit({ _tag, record, name });

export const add = Effect.fn("Blocks.add")(function* ({ subject, ...input }: BlockInput) {
  yield* refuseOwn(subject);
  const writer = yield* Writer;
  const adminId = yield* actingAdmin;
  const { id } = yield* known(
    first(
      writer
        .insert(blocks)
        .values({ ...input, ...columnsOf(subject), adminId, isAutomatic: false })
        .returning({ id: blocks.id }),
    ),
  );
  yield* logged("RecordSaved", "block", nameOf(subject));
  return id;
});

/** Changes one. If wsctl made it by itself, it is one of staff from now on. */
export const edit = Effect.fn("Blocks.edit")(function* (id: BlockId, { subject, ...input }: BlockInput) {
  yield* refuseOwn(subject);
  const writer = yield* Writer;
  const adminId = yield* actingAdmin;
  yield* asked(
    first(
      writer
        .update(blocks)
        .set({ ...input, ...columnsOf(subject), adminId, isAutomatic: false })
        .where(eq(blocks.id, id))
        .returning({ id: blocks.id }),
    ),
  );
  yield* logged("RecordSaved", "block", nameOf(subject));
});

export const remove = Effect.fn("Blocks.remove")(function* (id: BlockId) {
  const writer = yield* Writer;
  const { domain, network } = yield* asked(first(writer.delete(blocks).where(eq(blocks.id, id)).returning()));
  yield* logged("RecordDeleted", "block", network === null ? (domain ?? "") : writtenAs(network));
});

/** What is closed to an address, and by what. A network counts as closed as soon as a part of it is. */
export const trial = Effect.fn("Blocks.trial")(function* (address: TriedAddress) {
  const { settings } = yield* office;
  const blocked = Array.sort(
    yield* standing,
    Order.mapInput(Order.Boolean, ({ isAutomatic }: Stored) => isAutomatic),
  );
  if (!IpNetwork.isIpNetwork(address)) {
    const found = Array.findFirst(blocked, ({ domain }) => domain !== null && isBelow(domainOf(address), domain));
    const by = Option.match(found, { onNone: () => null, onSome: ({ id }) => ({ _tag: "Block", id }) as const });
    return { isTrusted: false, areas: [{ area: "accounts", by }] } satisfies BlockTrial;
  }
  const isTrusted = Array.some(yield* trusted, (network) => IpNetwork.containsNetwork(network, address));
  const meant = isTrusted
    ? []
    : Array.filter(blocked, ({ network }) => network !== null && IpNetwork.overlaps(network, address));
  const isPlace =
    Array.isReadonlyArrayEmpty(settings.staffNetworks) ||
    Array.some(settings.staffNetworks, (network) => IpNetwork.overlaps(network, address));
  return {
    isTrusted,
    areas: Array.map(BlockedArea.literals, (area) => {
      const found = Array.findFirst(
        meant,
        ({ areas }) => areas !== null && (Array.contains(areas, area) || Array.contains(areas, "everything")),
      );
      const elsewhere = area === "staff" && !isPlace ? ({ _tag: "Elsewhere" } as const) : null;
      return {
        area,
        by: Option.match(found, { onNone: () => elsewhere, onSome: ({ id }) => ({ _tag: "Block", id }) as const }),
      };
    }),
  } satisfies BlockTrial;
});

/** How many customers are named at most who signed in from a network. */
const mostNamed = 10;

/** The customers who signed in from a network lately, each with the last time. */
export const signedInFrom = Effect.fn("Blocks.signedInFrom")(function* (network: IpNetwork.IpNetwork) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const latest = read
    .selectDistinctOn([activities.userId], { userId: activities.userId, ip: activities.ip, at: activities.createdAt })
    .from(activities)
    .where(
      and(
        gt(activities.createdAt, DateTime.subtractDuration(now, Duration.days(toldDays))),
        sql`${activities.activity} ->> '_tag' = 'SignedIn'`,
        sql`nullif(${activities.ip}, '')::inet <<= ${IpNetwork.format(network)}::cidr`,
      ),
    )
    .orderBy(activities.userId, desc(activities.createdAt))
    .as("latest");
  const found = yield* read
    .select({
      id: customers.id,
      name: customers.name,
      group: { name: customerGroups.name, hue: customerGroups.hue },
      ip: latest.ip,
      at: latest.at,
    })
    .from(latest)
    .innerJoin(customers, eq(customers.ownerId, latest.userId))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .orderBy(desc(latest.at))
    .limit(mostNamed);
  return Array.map(found, ({ at, ip, ...customer }): SignedInFrom => ({ customer, ip, at }));
});

/** The networks that are never blocked. */
export const trustedList = Database.use(({ read }) =>
  read.select().from(trustedNetworks).orderBy(trustedNetworks.network),
).pipe(Effect.withSpan("Blocks.trustedList"));

export const trust = Effect.fn("Blocks.trust")(function* (input: TrustedNetworkInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(writer.insert(trustedNetworks).values(input).returning({ id: trustedNetworks.id })),
  );
  yield* logged("RecordSaved", "trustedNetwork", input.name);
  return id;
});

export const distrust = Effect.fn("Blocks.distrust")(function* (id: TrustedNetworkId) {
  const writer = yield* Writer;
  const { name } = yield* asked(first(writer.delete(trustedNetworks).where(eq(trustedNetworks.id, id)).returning()));
  yield* logged("RecordDeleted", "trustedNetwork", name);
});

/**
 * What closes the way in for staff with a password from where a visitor is: so
 * many failures within that time, for as long. Nothing does if the operator
 * wants that, or trusts the network.
 */
export const pauseFor = Effect.fnUntraced(function* (ip: string) {
  const { settings } = yield* office;
  const { blockStaffAfter: most, blockStaffFor } = settings;
  const visitor = networkOfVisitor(ip);
  return Predicate.isNull(most) || Option.isNone(visitor) || isWithin(yield* trusted, ip)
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
  // What staff said of the same network stands beside it.
  yield* writer
    .insert(blocks)
    .values({ network, areas: ["staff"], reason: "", until, isAutomatic: true, createdAt: now })
    .onConflictDoUpdate({
      target: blocks.network,
      targetWhere: eq(blocks.isAutomatic, true),
      set: { until, createdAt: now },
    });
  const name = writtenAs(network);
  yield* audit({ _tag: "VisitorBlocked", network: name }).pipe(Effect.provideService(Actor, { _tag: "Guest", ip }));
  if (lately === 0) yield* mailStaff({ _tag: "StaffVisitorBlocked", network: name, email, until });
});
