/** What other name servers would answer for a domain, so that nothing is missing when it is led to them. */
import { Array, Effect, Match, Option, Schema } from "effect";
import type * as Dns from "effect/net/Dns";
import * as NetAddress from "effect/net/NetAddress";

import type { Delegation } from "#domain/Domains";
import type { HostName } from "#domain/Text";
import { type Compared, ZoneRecord } from "#domain/Zone";
import * as ZoneFile from "#domain/ZoneFile";

import * as Limits from "./Limits.ts";
import * as Management from "./Management.ts";
import { NameServers, withoutDot } from "./modules/NameServers.ts";
import { domainAt, type Subject } from "./Registrars.ts";

/** Each comparison asks for up to as many records as a domain can have. */
const comparisons: Limits.Limit = { limit: 20, window: "1 hour" };

/** Whoever waits for them waits for this at most. */
const patience = "20 seconds";

/** What is asked for in the domain name system. The rest only the registrar knows. */
const Askable = Schema.Struct({
  host: Schema.String,
  _tag: Schema.Literals(["A", "AAAA", "CNAME", "MX", "TXT", "SRV"]),
});
const isAskable = Schema.is(Askable);

/** What a record of the domain name system says, as it stands among those of a domain. */
const saidBy = Match.type<Dns.DnsRecord>().pipe(
  Match.tags({
    A: ({ address }) => ({ _tag: "A", address: NetAddress.formatIp(address) }),
    AAAA: ({ address }) => ({ _tag: "AAAA", address: NetAddress.formatIp(address) }),
    CNAME: ({ target }) => ({ _tag: "CNAME", target: withoutDot(target) }),
    MX: ({ exchange, priority }) => ({ _tag: "MX", priority, target: withoutDot(exchange) }),
    TXT: ({ chunks }) => ({ _tag: "TXT", text: Array.join(chunks, "") }),
    SRV: ({ port, priority, target, weight }) => ({ _tag: "SRV", priority, weight, port, target: withoutDot(target) }),
  }),
  Match.orElse(() => null),
);

/** What they say of the name and the kind of a record. Nothing if they do not answer. */
const answersFor = (dns: Dns.Dns["Service"], domain: HostName, { _tag, host, ttl }: ZoneRecord & typeof Askable.Type) =>
  dns.resolve(host === "@" ? domain : `${host}.${domain}`, _tag).pipe(
    Effect.catchIf(
      ({ reason }) => reason === "NotFound",
      () => Effect.succeed(Array.empty<Dns.DnsRecord>()),
    ),
    Effect.map(
      Array.flatMap((record) =>
        Option.toArray(Schema.decodeUnknownOption(ZoneRecord)({ ...saidBy(record), host, ttl })),
      ),
    ),
    Effect.option,
    Effect.map(Option.getOrNull),
  );

/** What these name servers answer for each record of a domain. */
export const compare = Effect.fn("Delegations.compare")(function* (subject: Subject, nameservers: Delegation) {
  yield* Limits.allow(["comparison", subject.id], comparisons);
  const { name } = yield* domainAt(subject);
  const { records } = yield* Management.records(subject);
  const asked = Array.filter(records ?? [], isAskable);
  const found = yield* NameServers.use(({ among }) => among(nameservers)).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeedNone,
        onSome: (dns) =>
          Effect.asSome(Effect.forEach(asked, (record) => answersFor(dns, name, record), { concurrency: 10 })),
      }),
    ),
    Effect.scoped,
    Effect.timeoutOption(patience),
    Effect.map(Option.flatten),
  );
  return Array.map(asked, (record, index): Compared => ({ record, found: Option.getOrNull(found)?.[index] ?? null }));
});

/** The records of a domain as a zone file. */
export const zoneFile = Effect.fn("Delegations.zoneFile")(function* (subject: Subject) {
  const { name } = yield* domainAt(subject);
  const { others, records } = yield* Management.records(subject);
  return ZoneFile.write(name, records ?? [], others);
});
