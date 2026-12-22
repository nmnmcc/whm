/**
 * The domains of hosting services as the internet sees them: whether their
 * names lead to the server of their service, and which certificate their
 * websites show. Each is looked at once a day, in groups of a few, and what was
 * seen is kept until the next look.
 */
import { and, eq, isNotNull, notExists } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Predicate, Struct } from "effect";
import * as Dns from "effect/net/Dns";
import * as NetAddress from "effect/net/NetAddress";

import { type HostedFilter, type HostedLook, type Leading, type StaffHostedLook, stateOf } from "#domain/Hosted";
import type { ServiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { HostName } from "#domain/Text";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import { Jobs } from "./Jobs.ts";
import * as Limits from "./Limits.ts";
import { Certificates, missing } from "./modules/Certificates.ts";
import { Account, asked, audit, Office, operation } from "./Operation.ts";
import { ofPayer, payerFrom } from "./Reference.ts";
import * as Taxes from "./Taxes.ts";

/** How many domains a job looks at. A job that fails is tried again with no more than these. */
const group = 20;

/**
 * Has the domains of all running hosting services looked at, in groups, and
 * answers how many there are. Orders with the same key are made once.
 */
export const orderLooks = Effect.fn("Hosted.orderLooks")(function* (key: string) {
  const { read } = yield* Database;
  const jobs = yield* Jobs;
  const { hostedLooks, services } = tables;
  // What was seen of services that ended, or that have no domain now, is of no use any more.
  yield* Writer.use((writer) =>
    writer.delete(hostedLooks).where(
      notExists(
        writer
          .select({ id: services.id })
          .from(services)
          .where(
            and(eq(services.id, hostedLooks.serviceId), eq(services.status, "active"), isNotNull(services.domain)),
          ),
      ),
    ),
  );
  const hosted = yield* read.query.services.findMany({
    where: { status: "active", domain: { isNotNull: true } },
    columns: { id: true },
    orderBy: { id: "asc" },
  });
  yield* Effect.forEach(
    Array.chunksOf(Array.map(hosted, Struct.get("id")), group),
    (serviceIds, index) => jobs.offer({ _tag: "Look", serviceIds }, { id: `look:${key}:${index}`, once: true }),
    { discard: true },
  );
  return hosted.length;
});

/** Has all hosted domains looked at now, as after a move of many websites. Once an hour is enough for that. */
export const lookAgain = Effect.gen(function* () {
  yield* Limits.allow(["hosted looks"], { limit: 1, window: "1 hour" });
  const { now } = yield* Office;
  const services = yield* orderLooks(DateTime.formatIso(now));
  yield* audit({ _tag: "HostedLooksOrdered", services });
}).pipe(Effect.withSpan("Hosted.lookAgain"));

/** The addresses of a name, those of IPv4 first. Nothing if nobody could tell. */
export const addressesOf = (name: HostName) =>
  Effect.gen(function* () {
    const dns = yield* Dns.Dns;
    const ofType = (type: "A" | "AAAA") =>
      dns.resolve(name, type).pipe(
        Effect.map(Array.map(({ address }) => NetAddress.formatIp(address))),
        Effect.catchIf(
          ({ reason }) => reason === "NotFound",
          () => Effect.succeed([]),
        ),
      );
    const [v4, v6] = yield* Effect.all([ofType("A"), ofType("AAAA")], { concurrency: 2 });
    return Option.some([...v4, ...v6]);
  }).pipe(Effect.catchTag("DnsError", () => Effect.succeedNone));

/** Where a name leads that has these addresses, if the server of its service has those. */
export const leadingOf = (found: Option.Option<ReadonlyArray<string>>, own: ReadonlyArray<string>): Leading =>
  Option.match(found, {
    onNone: () => "unknown",
    onSome: (addresses) =>
      Array.isReadonlyArrayEmpty(addresses)
        ? "nowhere"
        : Array.some(addresses, (address) => Array.contains(own, address))
          ? "here"
          : "elsewhere",
  });

/**
 * Looks at the domain of one service, and keeps what was seen. A service
 * without one is passed over. The servers that are asked are those of
 * customers and may never answer, so no transaction waits for them.
 */
const lookAt = Effect.fnUntraced(function* (serviceId: ServiceId) {
  const { read } = yield* Database;
  const service = yield* read.query.services.findFirst({
    where: { id: serviceId },
    columns: { id: true, domain: true, ip: true },
    with: { server: { columns: { hostname: true, ip: true } } },
  });
  const domain = service?.domain ?? null;
  if (Predicate.isNull(domain) || service === undefined) return;
  const { server } = service;
  // A server is known by the addresses entered for it and by those of its own name.
  const serverAddresses = Predicate.isNull(server) ? Option.none() : yield* addressesOf(server.hostname);
  const own = Array.filter(
    [service.ip, server?.ip ?? "", ...Option.getOrElse(serverAddresses, () => [])],
    (address) => address !== "",
  );
  const found = yield* addressesOf(domain);
  const addresses = Option.getOrElse(found, () => []);
  const certificates = yield* Certificates;
  const certificate = yield* Option.match(Array.head(addresses), {
    onNone: () => Effect.succeed(missing("no_address")),
    onSome: (address) => certificates.read(domain, address),
  });
  const now = yield* DateTime.now;
  const look = {
    serviceId,
    domain,
    checkedAt: now,
    addresses: Array.take(addresses, 20),
    leading: leadingOf(found, own),
    certificate,
    certificateState: stateOf(certificate, now),
  };
  yield* operation(
    Writer.use((writer) =>
      writer
        .insert(tables.hostedLooks)
        .values(look)
        .onConflictDoUpdate({ target: tables.hostedLooks.serviceId, set: look }),
    ),
  );
});

/** Looks at the domains of some services, a few at once. */
export const look = (serviceIds: ReadonlyArray<ServiceId>) =>
  Effect.forEach(serviceIds, lookAt, { concurrency: 4, discard: true });

const lookOf = (serviceId: ServiceId) =>
  Effect.map(
    Database.use(({ read }) => read.query.hostedLooks.findFirst({ where: { serviceId } })),
    (found): HostedLook | null => found ?? null,
  );

/** What was seen of the domain of a service of the account, if it was looked at. */
export const ofService = Effect.fn("Hosted.ofService")(function* (serviceId: ServiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  yield* asked(
    read.query.services.findFirst({ where: { id: serviceId, customerId: customer.id }, columns: { id: true } }),
  );
  return yield* lookOf(serviceId);
});

/** What was seen of the domain of any service, for staff. */
export const staffOfService = Effect.fn("Hosted.staffOfService")(function* (serviceId: ServiceId) {
  const { read } = yield* Database;
  yield* asked(read.query.services.findFirst({ where: { id: serviceId }, columns: { id: true } }));
  return yield* lookOf(serviceId);
});

/** The hosted domains as they were seen, those of the newest services first. */
export const list = Effect.fn("Hosted.list")(function* ({ before, show }: HostedFilter) {
  const { read } = yield* Database;
  const taxation = yield* Taxes.now;
  const found = yield* read.query.hostedLooks.findMany({
    where: {
      serviceId: after(before),
      leading: given(show === "astray" ? { in: ["elsewhere", "nowhere"] } : undefined),
      certificateState: given(show === "certificates" ? { ne: "valid" } : undefined),
    },
    with: {
      service: {
        columns: { id: true },
        with: { customer: ofPayer, server: { columns: { name: true } } },
      },
    },
    orderBy: { serviceId: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ service, ...seen }): StaffHostedLook => ({
      ...seen,
      customer: payerFrom(service.customer, taxation).customer,
      server: service.server?.name ?? null,
    })),
  );
});
