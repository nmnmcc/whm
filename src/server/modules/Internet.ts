/**
 * Registries and websites as wsctl reaches them on the internet. Staff and
 * customers enter where to ask, so every connection made here goes only to
 * addresses on the internet: nobody can use these questions to look into the
 * network of wsctl itself.
 */
import { connect } from "node:tls";

import { NodeDns, NodeSocket } from "@effect/platform-node";
import { Array, Duration, Effect, Equal, Exit, HashMap, Layer, Option, pipe, Schema, Stream, String } from "effect";
import type * as Digest from "effect/crypto/Digest";
import { HttpClient, HttpClientRequest } from "effect/http";
import * as Dns from "effect/net/Dns";
import * as NetAddress from "effect/net/NetAddress";
import * as Socket from "effect/socket/Socket";

import type { Certificate } from "#domain/Hosted";
import type { HostName } from "#domain/Text";

import { beyond } from "../database/Changes.ts";
import { isPublic, Reach } from "../security/Reach.ts";
import { certificateOf, Certificates, issuerOf, missing } from "./Certificates.ts";
import * as DnsKeys from "./DnsKeys.ts";
import { type Admits, barring, connector, isBarred, lookingUp } from "./Guard.ts";
import { exchange, glance, isSuccess, json } from "./Http.ts";
import { Links } from "./Links.ts";
import { unreachable } from "./ModuleError.ts";
import { NameServers } from "./NameServers.ts";
import { rdapAddress, Registries } from "./Registries.ts";
import { clientOf } from "./Undici.ts";

/** Registries and websites are on the internet, and nowhere else. */
const { admits: onTheInternet } = Reach.within([]);

/** IANA's list of RDAP servers (RFC 9224). */
const bootstrap = "https://data.iana.org/rdap/dns.json";
const Bootstrap = Schema.Struct({
  services: Schema.Array(Schema.Tuple([Schema.Array(Schema.String), Schema.Array(Schema.String)])),
});

/** Whoever waits for a search waits for this at most. */
const patience = "10 seconds";

/** In characters. Records of a single name are far shorter. */
const longest = 64 * 1024;

const isClosed = ({ reason }: Socket.SocketError) => reason._tag === "SocketCloseError" && reason.code === 1000;

/** One line with the name, and the answer until the server closes the connection. */
const asked = (admits: Admits, port: number, server: string, name: HostName) =>
  NodeSocket.makeNet({ host: server, port, lookup: lookingUp(admits, false), openTimeout: patience }).pipe(
    Effect.tap(beyond),
    Effect.flatMap((socket) =>
      // Nothing more is sent, but the connection stays open both ways: some servers stop when the asker does.
      Stream.concat(Stream.make(`${name}\r\n`), Stream.never).pipe(
        Stream.pipeThroughChannelOrFail(Socket.toChannel(socket)),
        Stream.catchIf(isClosed, () => Stream.empty),
        Stream.decodeText,
        Stream.runFoldEffect(
          () => "",
          (read, piece) =>
            read.length + piece.length > longest
              ? unreachable("The answer is too long.")
              : Effect.succeed(read + piece),
        ),
      ),
    ),
    Effect.timeoutOrElse({ duration: patience, orElse: () => unreachable("There was no answer in time.") }),
    Effect.catchTag("SocketError", ({ reason }) => unreachable(`The connection failed (${reason._tag}).`)),
  );

/** Asks a WHOIS server, which the rule must admit. */
export const whoisOver =
  ({ admits, port }: { readonly admits: Admits; readonly port: number }) =>
  (server: string, name: HostName) =>
    isBarred(admits, server, false)
      ? unreachable(`The connection failed (${barring}).`)
      : asked(admits, port, server, name);

/** Registries whose RDAP servers a rule admits, which are those on the internet for wsctl itself. */
export const registriesWithin = Effect.fnUntraced(function* (admits: Admits) {
  const client = HttpClient.followRedirects(yield* clientOf({ connect: connector(admits) }, yield* Effect.scope), 3);
  const get = (address: URL, accept: string) =>
    exchange(client, HttpClientRequest.get(address, { acceptJson: false, headers: { accept } })).pipe(
      Effect.timeoutOrElse({ duration: patience, orElse: () => unreachable("There was no answer in time.") }),
    );
  const listed = yield* get(new URL(bootstrap), "application/json").pipe(
    Effect.filterOrElse(isSuccess, ({ status }) => unreachable(`IANA answered with status ${status}.`)),
    Effect.flatMap(json(Bootstrap)),
    Effect.map(({ services: all }) =>
      HashMap.fromIterable(
        Array.flatMap(all, ([extensions, addresses]) =>
          Option.match(
            Array.findFirst(addresses, (address) => String.startsWith("https://")(address) && URL.canParse(address)),
            { onNone: () => [], onSome: (address) => Array.map(extensions, (one) => [one, new URL(address)] as const) },
          ),
        ),
      ),
    ),
    // The list changes seldom; if IANA cannot be reached, it is asked again soon.
    Effect.cachedWithTTL((exit) => (Exit.isSuccess(exit) ? "1 day" : "10 minutes")),
  );
  return Registries.of({
    rdapServer: (topLevel) => Effect.map(listed, HashMap.get(topLevel)),
    rdap: (server, name) => get(rdapAddress(server, name), "application/rdap+json"),
    // WHOIS knows no encryption.
    whois: whoisOver({ admits: isPublic, port: 43 }),
  });
});

/** Asks the servers of files, if a rule admits them. */
export const linksWithin = Effect.fnUntraced(function* (admits: Admits) {
  const client = pipe(
    yield* clientOf({ connect: connector(admits) }, yield* Effect.scope),
    // Each answer is given up once its status is known, however large the file is that comes with it.
    HttpClient.withScope,
    HttpClient.followRedirects(5),
    HttpClient.mapRequest(HttpClientRequest.setHeader("user-agent", "wsctl")),
  );
  const asking = (request: HttpClientRequest.HttpClientRequest) =>
    Effect.map(glance(client, request), ({ status }) => status).pipe(
      Effect.timeoutOrElse({ duration: patience, orElse: () => unreachable("There was no answer in time.") }),
    );
  return Links.of({
    ask: (address) =>
      asking(HttpClientRequest.head(address)).pipe(
        // Some servers know no question for the head alone, and answer it as if nothing were there.
        Effect.filterOrElse(
          (status) => status < 400,
          () => asking(HttpClientRequest.get(address)),
        ),
      ),
  });
});

/** So many addresses are asked at most. Others would hardly answer if none of these does. */
const mostServers = 4;

/** Asks the name server at an address for the keys of a domain. An answer with keys is often too long for one packet, so there is a connection. */
const askedForKeys = (address: string, port: number, domain: HostName) =>
  NodeSocket.makeNet({ host: address, port, openTimeout: "3 seconds" }).pipe(
    Effect.flatMap((socket) =>
      Stream.concat(Stream.make(DnsKeys.question(domain)), Stream.never).pipe(
        Stream.pipeThroughChannelOrFail(Socket.toChannel(socket)),
        Stream.scan(
          () => new Uint8Array(),
          (read, piece) => Uint8Array.from([...read, ...piece]),
        ),
        Stream.filter(DnsKeys.isWhole),
        Stream.runHead,
      ),
    ),
    Effect.flatMap(Effect.fromOption),
    Effect.scoped,
    Effect.timeout("5 seconds"),
    Effect.flatMap((answer) => DnsKeys.keysIn(domain, answer)),
  );

/** Name servers whose addresses a rule admits. DNS knows no encryption. */
export const nameServersWithin = Effect.fnUntraced(function* ({
  admits,
  port,
}: {
  readonly admits: Admits;
  readonly port: number;
}) {
  const dns = yield* Dns.Dns;
  const context = yield* Effect.context<Digest.Digest>();
  const addressesOf = Effect.fnUntraced(function* (names: ReadonlyArray<HostName>) {
    yield* beyond;
    const found = yield* Effect.forEach(
      names,
      (name) => Effect.orElseSucceed(dns.lookup(name), () => Array.empty<NetAddress.IpAddress>()),
      { concurrency: "unbounded" },
    );
    const admitted = Array.filter(
      Array.dedupe(Array.map(Array.flatten(found), NetAddress.formatIp)),
      (address) => !isBarred(admits, address, false),
    );
    return Array.take(admitted, mostServers);
  });
  return NameServers.of({
    among: (names) =>
      Effect.gen(function* () {
        const addresses = yield* addressesOf(names);
        if (Array.isReadonlyArrayEmpty(addresses)) return Option.none();
        const nameServers = Array.map(addresses, (address) => ({ address, port }));
        return Option.some(yield* Effect.orDie(NodeDns.make({ nameServers, timeout: "3 seconds", tries: 1 })));
      }),
    keysOf: (names, domain) =>
      Effect.gen(function* () {
        const answers = yield* Effect.forEach(
          yield* addressesOf(names),
          (address) => Effect.option(askedForKeys(address, port, domain)),
          { concurrency: "unbounded" },
        );
        // One that lacks a key would answer what whoever checks it takes for a lie.
        return Option.map(Array.head(Array.getSomes(answers)), (first) =>
          Array.filter(first, (key) =>
            Array.every(Array.getSomes(answers), (keys) => Array.some(keys, (other) => Equal.equals(other, key))),
          ),
        );
      }).pipe(Effect.provideContext(context)),
  });
});

/** Reads the certificate that the server at an address on the internet shows for a name. */
export const readCertificate = (name: HostName, address: string): Effect.Effect<Certificate> =>
  isBarred(onTheInternet, address, true)
    ? Effect.succeed(missing("not_public"))
    : Effect.callback<Certificate>((resume) => {
        const socket = connect({
          host: address,
          lookup: lookingUp(onTheInternet, true),
          port: 443,
          servername: name,
          rejectUnauthorized: false,
        });
        socket.setTimeout(Duration.toMillis(patience), () => {
          socket.destroy();
          resume(Effect.succeed(missing("no_answer")));
        });
        socket.on("error", ({ message }) => resume(Effect.succeed(missing("failed", message))));
        socket.on("secureConnect", () => {
          const peer = socket.getPeerCertificate();
          socket.end();
          // Without a certificate, the peer is an empty object.
          if (!("valid_to" in peer)) return resume(Effect.succeed(missing("no_certificate")));
          // Node checks the name as well, and says in a code why it does not trust a certificate.
          const problem = socket.authorized ? null : `${socket.authorizationError}`;
          return resume(Effect.succeed(certificateOf({ issuer: issuerOf(peer), validTo: peer.valid_to }, problem)));
        });
        return Effect.sync(() => socket.destroy());
      });

export const layer = Layer.mergeAll(
  Layer.effect(Registries, registriesWithin(onTheInternet)),
  // Such an address may well be one without encryption. Nothing is told there but which file is meant.
  Layer.effect(Links, linksWithin(isPublic)),
  Layer.effect(NameServers, nameServersWithin({ admits: isPublic, port: 53 })),
  Layer.succeed(Certificates, Certificates.of({ read: readCertificate })),
);
