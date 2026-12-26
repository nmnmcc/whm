/**
 * The internet as the demo plays it: the names of websites lead to the
 * addresses that are said here, and their servers show the certificates that
 * are said here. Names that are not said lead to the one server of the sample,
 * which shows a certificate that is valid for two more months. Everything that
 * a website is asked for is there, unless it says otherwise.
 */
import { Array, DateTime, Effect, Layer, Option, Record, Result } from "effect";
import * as Dns from "effect/net/Dns";
import * as Host from "effect/net/Host";
import * as NetAddress from "effect/net/NetAddress";

import { SigningKey } from "#domain/Signing";
import type { HostName } from "#domain/Text";
import { Certificates, missing } from "#server/modules/Certificates";
import { Links } from "#server/modules/Links";
import { unreachable } from "#server/modules/ModuleError";
import { NameServers } from "#server/modules/NameServers";

/** What the server at an address shows: a certificate valid for some days from the moment it is read, or none. */
export type Shows = { readonly issuer: string; readonly days: number; readonly problem: string | null } | null;

export interface Website {
  readonly addresses: ReadonlyArray<string>;
  /** Its name has none, unless it says some. */
  readonly nameservers?: ReadonlyArray<string>;
  readonly shows: Shows;
  /** With which it signs the domains that it answers for, if it is a name server. */
  readonly keys?: ReadonlyArray<SigningKey>;
  /** The status with which it answers for whatever it is asked. */
  readonly status?: number;
}

/** Websites by their names. */
export type Websites = Record.ReadonlyRecord<string, Website>;

/** A key with which name servers sign. */
export const key = SigningKey.make({
  keyTag: 41_702,
  algorithm: 13,
  digestType: 2,
  digest: "3A7F91C40E5BD28644AF17E9B0C358D16E02B7D9F4138CA5570B2E61C98D4AF3",
});

const usual: Website = {
  addresses: ["203.0.113.10"],
  nameservers: ["ns1.example.net", "ns2.example.net"],
  keys: [key],
  shows: { issuer: "Let's Encrypt", days: 60, problem: null },
};

/** Websites of the sample that need care. */
export const sample: Websites = {
  // Moved to another provider, and still paid for here.
  "jonas-weber.example": {
    addresses: ["198.51.100.23"],
    nameservers: ["ns1.example.org", "ns2.example.org"],
    shows: { issuer: "Sectigo Limited", days: 300, problem: null },
  },
  // The name was given up.
  "raman.example": { addresses: [], shows: null },
  "oliveira.example": { addresses: ["203.0.113.10"], shows: { issuer: "Let's Encrypt", days: 9, problem: null } },
  "weijie.example": {
    addresses: ["203.0.113.10"],
    shows: { issuer: "weijie.example", days: 3650, problem: "DEPTH_ZERO_SELF_SIGNED_CERT" },
  },
};

const recordOf = (address: string) =>
  Result.match(NetAddress.ipv4FromString(address), {
    onSuccess: (ipv4) => Dns.makeRecord("A", { address: ipv4 }),
    onFailure: () =>
      Result.flatMap(NetAddress.ipv6FromString(address), (ipv6) => Dns.makeRecord("AAAA", { address: ipv6 })),
  });

/** Names in records are complete, which the dot at their end says. */
const nameserver = (name: string) =>
  Result.flatMap(Host.domainNameFromString(`${name}.`), (host) => Dns.makeRecord("NS", { host }));

const notFound = (hostname: string) => new Dns.DnsError({ reason: "NotFound", method: "resolve", hostname });

/** The internet with the websites that are said at the moment, and the server of the sample for every other name. */
export const layer = (websites: Effect.Effect<Websites>) => {
  const websiteOf = (name: string): Effect.Effect<Website> =>
    Effect.map(websites, (said) => Option.getOrElse(Record.get(said, name), () => usual));
  const addressesOf = (name: string) =>
    Effect.flatMap(websiteOf(name), ({ addresses }) =>
      Effect.fromResult(Result.all(Array.map(addresses, recordOf))),
    ).pipe(Effect.orDie);
  const nameserversOf = (name: string) =>
    Effect.flatMap(websiteOf(name), ({ nameservers = [] }) =>
      Effect.fromResult(Result.all(Array.map(nameservers, nameserver))),
    ).pipe(Effect.orDie);
  const dns = Dns.make({
    lookup: (host) =>
      Effect.map(
        addressesOf(host),
        Array.map(({ address }) => address),
      ),
    resolve: (name, type) =>
      Effect.flatMap(Effect.all([addressesOf(name), nameserversOf(name)]), ([addresses, nameservers]) => {
        const ofType = Array.filter([...addresses, ...nameservers], ({ _tag }) => _tag === type);
        return Array.isReadonlyArrayEmpty(ofType) ? Effect.fail(notFound(name)) : Effect.succeed(ofType);
      }),
  });
  const certificates = Certificates.of({
    read: (name, address) =>
      Effect.flatMap(websiteOf(name), ({ addresses, shows }) => {
        if (!Array.contains(addresses, address))
          return Effect.succeed(missing("failed", `connect ECONNREFUSED ${address}:443`));
        if (shows === null) return Effect.succeed(missing("no_certificate"));
        return Effect.map(DateTime.now, (now) => ({
          _tag: "Shown" as const,
          issuer: shows.issuer,
          validUntil: DateTime.add(now, { days: shows.days }),
          problem: shows.problem,
        }));
      }),
  });
  const answering = (names: ReadonlyArray<HostName>) =>
    Effect.map(
      Effect.forEach(names, websiteOf),
      Array.filter(({ addresses }) => Array.isReadonlyArrayNonEmpty(addresses)),
    );
  /** Whatever name servers are asked, they know what all others do, as long as they are anywhere themselves. */
  const nameServers = NameServers.of({
    among: (names) =>
      Effect.map(answering(names), (found) =>
        Array.isReadonlyArrayNonEmpty(found) ? Option.some(dns) : Option.none(),
      ),
    keysOf: (names) => Effect.map(answering(names), (found) => Option.map(Array.head(found), ({ keys = [] }) => keys)),
  });
  const links = Links.of({
    ask: ({ hostname }) =>
      Effect.flatMap(websiteOf(hostname), ({ addresses, status = 200 }) =>
        Array.isReadonlyArrayEmpty(addresses) ? unreachable("The name leads nowhere.") : Effect.succeed(status),
      ),
  });
  return Layer.mergeAll(
    Layer.succeed(Dns.Dns, dns),
    Layer.succeed(Links, links),
    Layer.succeed(Certificates, certificates),
    Layer.succeed(NameServers, nameServers),
  );
};
