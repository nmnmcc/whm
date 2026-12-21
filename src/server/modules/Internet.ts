/**
 * Registries and websites as wsctl reaches them on the internet. Staff and
 * customers enter where to ask, so every connection made here goes only to
 * addresses on the internet: nobody can use these questions to look into the
 * network of wsctl itself.
 */
import { lookup as resolve, type LookupAddress } from "node:dns";
import type { LookupFunction } from "node:net";
import { connect } from "node:tls";

import { NodeHttpClient, NodeSocket } from "@effect/platform-node";
import { Array, Context, Duration, Effect, Exit, HashMap, Layer, Option, Schema, Stream, String } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import * as Socket from "effect/socket/Socket";

import type { Certificate } from "#domain/Hosted";
import type { HostName } from "#domain/Text";

import { beyond } from "../database/Changes.ts";
import { isPublic } from "../security/Reach.ts";
import { certificateOf, Certificates, missing } from "./Certificates.ts";
import { exchange, isSuccess, json } from "./Http.ts";
import { unreachable } from "./ModuleError.ts";
import { rdapAddress, Registries } from "./Registries.ts";

/** Resolves names as usual, and keeps only addresses on the internet. */
export const publicOnly: LookupFunction = (hostname, options, callback) =>
  resolve(hostname, { ...options, all: true }, (error, found: ReadonlyArray<LookupAddress>) => {
    const outward = Array.filter(found ?? [], ({ address }) => isPublic(address));
    const [first] = outward;
    if (error !== null || first === undefined) {
      callback(error ?? new Error(`${hostname} has no address on the internet.`), "", 4);
    } else if (options.all === true) {
      callback(null, outward);
    } else {
      callback(null, first.address, first.family);
    }
  });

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

/** Asks a WHOIS server: one line with the name, and the answer until the server closes the connection. */
export const whoisOver =
  ({ lookup, port }: { readonly lookup: LookupFunction; readonly port: number }) =>
  (server: string, name: HostName) =>
    NodeSocket.makeNet({ host: server, port, lookup, openTimeout: patience }).pipe(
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

const make = Effect.gen(function* () {
  const services = yield* Layer.build(NodeHttpClient.layerUndiciOptions({ connect: { lookup: publicOnly } }));
  const client = HttpClient.followRedirects(Context.get(services, HttpClient.HttpClient), 3);
  const get = (address: URL, accept: string) =>
    Effect.andThen(
      beyond,
      exchange(client, HttpClientRequest.get(address, { acceptJson: false, headers: { accept } })),
    ).pipe(Effect.timeoutOrElse({ duration: patience, orElse: () => unreachable("There was no answer in time.") }));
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
    whois: whoisOver({ lookup: publicOnly, port: 43 }),
  });
});

/** One field of the name of an issuer. A certificate may repeat a field, which is then a list. */
const fieldOf = (value: string | ReadonlyArray<string> | undefined): string =>
  value === undefined ? "" : typeof value === "string" ? value : Array.join(value, ", ");

/** Reads the certificate that the server at an address on the internet shows for a name. */
export const readCertificate = (name: HostName, address: string): Effect.Effect<Certificate> =>
  isPublic(address)
    ? Effect.callback<Certificate>((resume) => {
        const socket = connect({ host: address, port: 443, servername: name, rejectUnauthorized: false });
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
          const issuer = fieldOf(peer.issuer.O) || fieldOf(peer.issuer.CN);
          // Node checks the name as well, and says in a code why it does not trust a certificate.
          const problem = socket.authorized ? null : `${socket.authorizationError}`;
          return resume(Effect.succeed(certificateOf({ issuer, validTo: peer.valid_to }, problem)));
        });
        return Effect.sync(() => socket.destroy());
      })
    : Effect.succeed(missing("not_public"));

export const layer = Layer.merge(
  Layer.effect(Registries, make),
  Layer.succeed(Certificates, Certificates.of({ read: readCertificate })),
);
