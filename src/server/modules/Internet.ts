/**
 * Registries as whm reaches them on the internet. Staff enter where to ask,
 * so every connection made here goes only to addresses on the internet:
 * nobody can use these questions to look into the network of whm itself.
 */
import { lookup as resolve, type LookupAddress } from "node:dns";
import type { LookupFunction } from "node:net";

import { NodeHttpClient, NodeSocket } from "@effect/platform-node";
import { Array, Context, Effect, Exit, HashMap, Layer, Option, Result, Schema, Stream, String } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import * as IpNetwork from "effect/net/IpNetwork";
import * as NetAddress from "effect/net/NetAddress";
import * as Socket from "effect/socket/Socket";

import type { HostName } from "#domain/Text";

import { beyond } from "../database/Changes.ts";
import { exchange, isSuccess, json } from "./Http.ts";
import { unreachable } from "./ModuleError.ts";
import { rdapAddress, Registries } from "./Registries.ts";

/** What IANA sets aside for one's own machine and network, for documentation, and for ways of tunnelling into them. */
const setAside = Array.map(
  [
    "0.0.0.0/8",
    "10.0.0.0/8",
    "100.64.0.0/10",
    "127.0.0.0/8",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.0.0.0/24",
    "192.0.2.0/24",
    "192.88.99.0/24",
    "192.168.0.0/16",
    "198.18.0.0/15",
    "198.51.100.0/24",
    "203.0.113.0/24",
    "224.0.0.0/3",
    "::/127",
    "::ffff:0:0/96",
    "64:ff9b::/96",
    "64:ff9b:1::/48",
    "100::/64",
    "2001::/23",
    "2001:db8::/32",
    "2002::/16",
    "3fff::/20",
    "fc00::/7",
    "fe80::/10",
    "ff00::/8",
  ],
  IpNetwork.fromStringUnsafe,
);

/** Whether an address is one on the internet. */
export const isPublic = (address: string): boolean =>
  Result.match(NetAddress.ipFromString(address), {
    onFailure: () => false,
    onSuccess: (ip) => !Array.some(setAside, (network) => IpNetwork.contains(network, ip)),
  });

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

export const layer = Layer.effect(Registries, make);
