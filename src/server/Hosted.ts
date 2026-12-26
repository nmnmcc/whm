/**
 * Domains as the internet sees them: where their names lead, whether that is
 * the server of their hosting service, and which certificate their websites
 * show. Each name is looked at once a day, in groups of a few, and what was
 * seen is kept until the next look.
 */
import { and, eq, inArray, isNotNull, notExists } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Predicate, Schema, String, Struct } from "effect";
import * as Dns from "effect/net/Dns";
import * as NetAddress from "effect/net/NetAddress";

import {
  type DomainLook,
  type HostedFilter,
  type HostedLook,
  type Leading,
  type StaffHostedLook,
  stateOf,
} from "#domain/Hosted";
import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import { HostName } from "#domain/Text";
import { LiveDomainStatus, RunningServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import { Jobs } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Certificates, missing } from "./modules/Certificates.ts";
import { withoutDot } from "./modules/NameServers.ts";
import { Account, asked, audit, inquiry, Office, operation } from "./Operation.ts";
import { wayIn } from "./PanelChoices.ts";
import { ofPayer, payerFrom } from "./Reference.ts";
import { isOfOwnNetwork } from "./security/Reach.ts";
import * as Taxes from "./Taxes.ts";

/** How many names a job looks at. A job that fails is tried again with no more than these. */
const group = 20;

/** So many addresses and name servers of one name are kept. */
const most = 20;

/** Has some names looked at, in groups. */
const orderLooks = Effect.fnUntraced(function* (names: ReadonlyArray<HostName>) {
  const jobs = yield* Jobs;
  yield* Effect.forEach(
    Array.chunksOf(Array.dedupe(names), group),
    (some) => jobs.offer({ _tag: "Look", names: some }),
    { discard: true },
  );
});

/** The running hosting services that have a name. */
const hostedServices = Database.use(({ read }) =>
  read.query.services.findMany({
    where: { status: { in: [...RunningServiceStatus.literals] }, domain: { isNotNull: true } },
    columns: { id: true, domain: true },
    orderBy: { id: "asc" },
  }),
).pipe(Effect.map(Array.flatMap(({ domain, id }) => (Predicate.isNull(domain) ? [] : [{ id, name: domain }]))));

/** Whose names are looked at once a day: the running hosting services, and the registered domains. */
export const watched = Effect.all({
  hosted: hostedServices,
  registered: Database.use(({ read }) =>
    read.query.domains.findMany({
      where: { status: { in: [...LiveDomainStatus.literals] } },
      columns: { id: true, name: true },
      orderBy: { id: "asc" },
    }),
  ),
});

/** Forgets what was seen of services that ended, or that have no name now, and of names that nobody has here any more. */
const forget = Effect.gen(function* () {
  const writer = yield* Writer;
  const { domains, hostedLooks, looks, services } = tables;
  yield* writer.delete(hostedLooks).where(
    notExists(
      writer
        .select({ id: services.id })
        .from(services)
        .where(
          and(
            eq(services.id, hostedLooks.serviceId),
            inArray(services.status, RunningServiceStatus.literals),
            isNotNull(services.domain),
          ),
        ),
    ),
  );
  yield* writer.delete(looks).where(
    and(
      notExists(
        writer.select({ id: hostedLooks.serviceId }).from(hostedLooks).where(eq(hostedLooks.domain, looks.name)),
      ),
      notExists(
        writer
          .select({ id: domains.id })
          .from(domains)
          .where(and(eq(domains.name, looks.name), inArray(domains.status, LiveDomainStatus.literals))),
      ),
    ),
  );
});

/** Has the names of all running hosting services and of all registered domains looked at, and answers of how many. */
export const daily = Effect.gen(function* () {
  yield* forget;
  const { hosted, registered } = yield* watched;
  const all = [...hosted, ...registered];
  yield* orderLooks(Array.map(all, Struct.get("name")));
  return all.length;
}).pipe(Effect.withSpan("Hosted.daily"));

/** Has all hosted domains looked at now, as after a move of many websites. Once an hour is enough for that. */
export const lookAgain = Effect.gen(function* () {
  yield* Limits.allow(["hosted looks"], { limit: 1, window: "1 hour" });
  const services = yield* hostedServices;
  yield* orderLooks(Array.map(services, Struct.get("name")));
  yield* audit({ _tag: "HostedLooksOrdered", services: services.length });
}).pipe(Effect.withSpan("Hosted.lookAgain"));

/** The records of one type that a name has. That it has none is an answer, too. */
export const recordsOf = <T extends Dns.RecordType>(name: string, type: T) =>
  Dns.Dns.use((dns) => dns.resolve(name, type)).pipe(
    Effect.catchIf(
      ({ reason }) => reason === "NotFound",
      () => Effect.succeed([]),
    ),
  );

/** Those of its records of a type that say an address. */
const addressesIn = (name: HostName, type: "A" | "AAAA") =>
  Effect.map(
    recordsOf(name, type),
    Array.map(({ address }) => NetAddress.formatIp(address)),
  );

/** The addresses of a name, those of IPv4 first. Nothing if nobody could tell. */
export const addressesOf = (name: HostName) =>
  Effect.all([addressesIn(name, "A"), addressesIn(name, "AAAA")], { concurrency: 2 }).pipe(
    Effect.map(Array.flatten),
    Effect.option,
  );

/**
 * What anyone may be told of some addresses. The resolver of the operator may know names of the network in which wsctl
 * runs, and whoever does not run that network learns nothing of it.
 */
const forStrangers = (addresses: ReadonlyArray<string>) =>
  Array.filter(addresses, (address) => !isOfOwnNetwork(address));

/** Its addresses of IPv4 alone, as anyone may be told them. */
export const ipv4Of = (name: HostName) => Effect.option(Effect.map(addressesIn(name, "A"), forStrangers));

/** The name servers of a name. Nothing if nobody could tell. */
export const nameserversOf = (name: HostName) =>
  recordsOf(name, "NS").pipe(
    Effect.map((records) => Array.filterMap(records, ({ host }) => Schema.decodeResult(HostName)(withoutDot(host)))),
    Effect.option,
  );

/** Where a name leads that has these addresses, if the server of its service has those, as far as they are known. */
export const leadingOf = (found: Option.Option<ReadonlyArray<string>>, own: ReadonlyArray<string>): Leading =>
  Option.match(found, {
    onNone: () => "unknown",
    onSome: (addresses) =>
      Array.isReadonlyArrayEmpty(addresses)
        ? "nowhere"
        : Array.isReadonlyArrayEmpty(own)
          ? "unknown"
          : Array.some(addresses, (address) => Array.contains(own, address))
            ? "here"
            : "elsewhere",
  });

interface Placed {
  readonly ip: string;
  readonly product: Pick<typeof tables.products.$inferSelect, "module" | "moduleSettings"> | null;
  readonly server: { readonly hostname: HostName; readonly ip: string } | null;
}

/**
 * The addresses by which a service is known: the one entered for it, and those of the server to which one gets: the one
 * entered, and those of its name.
 */
const ownOf = Effect.fnUntraced(function* ({ ip, ...placed }: Placed) {
  const server = yield* wayIn(placed);
  const found = Predicate.isNull(server) ? Option.none() : yield* addressesOf(server.hostname);
  return Array.filter([ip, server?.ip ?? "", ...Option.getOrElse(found, () => [])], String.isNonEmpty);
});

/**
 * Looks at a name, and keeps what was seen of it, and whether it leads to the
 * servers of the services that have it. The servers that are asked are those
 * of customers and may never answer, so no transaction waits for them.
 */
const lookAt = Effect.fnUntraced(function* (name: HostName) {
  const services = yield* inquiry(
    Database.use(({ read }) =>
      read.query.services.findMany({
        where: { domain: name, status: { in: [...RunningServiceStatus.literals] } },
        columns: { id: true, ip: true },
        with: {
          product: { columns: { module: true, moduleSettings: true } },
          server: { columns: { hostname: true, ip: true } },
        },
        orderBy: { id: "asc" },
      }),
    ),
  );
  const [found, nameservers] = yield* Effect.all([addressesOf(name), nameserversOf(name)], { concurrency: 2 });
  const addresses = Option.getOrElse(found, () => []);
  const certificates = yield* Certificates;
  const certificate = yield* Option.match(Array.head(addresses), {
    onNone: () => Effect.succeed(missing("no_address")),
    onSome: (address) => certificates.read(name, address),
  });
  const leads = yield* Effect.forEach(services, ({ id: serviceId, ...placed }) =>
    Effect.map(ownOf(placed), (own) => ({ serviceId, domain: name, leading: leadingOf(found, own) })),
  );
  const now = yield* DateTime.now;
  const look = {
    name,
    checkedAt: now,
    addresses: Array.take(addresses, most),
    nameservers: Option.getOrNull(Option.map(nameservers, Array.take(most))),
    certificate,
    certificateState: stateOf(certificate, now),
  };
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { hostedLooks, looks } = tables;
      yield* writer.insert(looks).values(look).onConflictDoUpdate({ target: looks.name, set: look });
      yield* Effect.forEach(
        leads,
        (lead) =>
          writer.insert(hostedLooks).values(lead).onConflictDoUpdate({ target: hostedLooks.serviceId, set: lead }),
        { discard: true },
      );
    }),
  );
});

/** Looks at some names, a few at once. */
export const look = (names: ReadonlyArray<HostName>) =>
  Effect.forEach(names, lookAt, { concurrency: 4, discard: true });

const lookOfService = (serviceId: ServiceId) =>
  Database.use(({ read }) => read.query.hostedLooks.findFirst({ where: { serviceId }, with: { look: true } })).pipe(
    Effect.map((found): HostedLook | null => {
      if (found === undefined) return null;
      const { look: seen, ...hosted } = found;
      return { ...hosted, ...Struct.omit(seen, ["name"]) };
    }),
  );

/** What was seen of the domain that a service of the account has now, if it was looked at. */
export const ofService = Effect.fn("Hosted.ofService")(function* (serviceId: ServiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { domain } = yield* asked(
    read.query.services.findFirst({ where: { id: serviceId, customerId: customer.id }, columns: { domain: true } }),
  );
  const seen = yield* lookOfService(serviceId);
  return seen?.domain === domain ? { ...seen, addresses: forStrangers(seen.addresses) } : null;
});

/** Looks at the domain of a running service at once, for a customer who has just changed where it leads. */
export const lookFor = Effect.fn("Hosted.lookFor")(function* (customerId: CustomerId, id: ServiceId) {
  const { read } = yield* Database;
  const { settings } = yield* inquiry(Office);
  if (!settings.lookAtDomains) return yield* refuse("module_unavailable");
  const { domain } = yield* inquiry(
    asked(
      read.query.services.findFirst({
        where: { id, customerId, status: { in: [...RunningServiceStatus.literals] }, domain: { isNotNull: true } },
        columns: { domain: true },
      }),
    ),
  );
  return yield* look(Array.fromNullishOr(domain));
});

/** What was seen of the domain of any service, for staff. */
export const staffOfService = Effect.fn("Hosted.staffOfService")(function* (serviceId: ServiceId) {
  const { read } = yield* Database;
  yield* asked(read.query.services.findFirst({ where: { id: serviceId }, columns: { id: true } }));
  return yield* lookOfService(serviceId);
});

/** What was seen of a domain, if it was looked at. With a customer, only of one that is theirs. */
const lookOfDomain = Effect.fnUntraced(function* (id: DomainId, customer?: CustomerId) {
  const { read } = yield* Database;
  const { customerId, name } = yield* asked(
    read.query.domains.findFirst({
      where: { id, customerId: given(customer) },
      columns: { name: true, customerId: true },
    }),
  );
  const seen = yield* read.query.looks.findFirst({ where: { name }, columns: { name: false } });
  if (seen === undefined) return null;
  const hosting = yield* read.query.hostedLooks.findFirst({
    where: { domain: name, service: { customerId } },
    columns: { leading: true },
    orderBy: { serviceId: "desc" },
  });
  return { ...seen, leading: hosting?.leading ?? null } satisfies DomainLook;
});

/** What was seen of a domain of the account, if it was looked at. */
export const ofDomain = Effect.fn("Hosted.ofDomain")(function* (id: DomainId) {
  const { customer } = yield* Account;
  const seen = yield* lookOfDomain(id, customer.id);
  return seen === null ? null : { ...seen, addresses: forStrangers(seen.addresses) };
});

/** What was seen of any domain, for staff. */
export const staffOfDomain = Effect.fn("Hosted.staffOfDomain")((id: DomainId) => lookOfDomain(id));

/** The hosted domains as they were seen, those of the newest services first. */
export const list = Effect.fn("Hosted.list")(function* ({ before, show }: HostedFilter) {
  const { read } = yield* Database;
  const taxation = yield* Taxes.now;
  const found = yield* read.query.hostedLooks.findMany({
    where: {
      serviceId: after(before),
      leading: given(show === "astray" ? { in: ["elsewhere", "nowhere"] } : undefined),
      look: given(show === "certificates" ? { certificateState: { ne: "valid" } } : undefined),
    },
    with: {
      look: { columns: { name: false } },
      service: {
        columns: { id: true },
        with: { customer: ofPayer, server: { columns: { name: true } } },
      },
    },
    orderBy: { serviceId: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ look: seen, service, ...hosted }): StaffHostedLook => ({
      ...hosted,
      ...seen,
      customer: payerFrom(service.customer, taxation).customer,
      server: service.server?.name ?? null,
    })),
  );
});
