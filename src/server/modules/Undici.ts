/** The clients that drivers speak through, on the network. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect has no TLS socket that tells the certificate of the other side.
import { TLSSocket } from "node:tls";

import { NodeHttpClient } from "@effect/platform-node";
import { buildConnector } from "@effect/platform-node/Undici";
import { Cache, Context, Effect, Layer, type Scope } from "effect";
import { HttpClient, type HttpClientRequest } from "effect/http";

import type { Fingerprint } from "#domain/Servers";

import { beyond } from "../database/Changes.ts";
import { Reach } from "../security/Reach.ts";
import { connector } from "./Guard.ts";
import { Http, untrusted } from "./Http.ts";

/** A client with connections of its own, fresh as one that was built before would otherwise stand in for it. */
export const clientOf = (
  options: NonNullable<Parameters<typeof NodeHttpClient.layerUndiciOptions>[0]>,
  scope: Scope.Scope,
) =>
  Effect.map(Layer.buildWithScope(Layer.fresh(NodeHttpClient.layerUndiciOptions(options)), scope), (services) =>
    HttpClient.mapRequestEffect(Context.get(services, HttpClient.HttpClient), (request) => Effect.as(beyond, request)),
  );

/** How a client connects, with the certificate of the other side checked or not. */
type Connecting = (options: {
  readonly rejectUnauthorized: boolean;
  /** How many sessions are kept, with which a later connection to the same server is made sooner. */
  readonly maxCachedSessions?: number;
}) => buildConnector.connector;

/**
 * Connects to a server that shows the certificate with this fingerprint,
 * whoever signed it, and to no other. The certificate is not checked
 * otherwise, as it is trusted as it is.
 */
const pinnedTo = (certificate: Fingerprint | null, connecting: Connecting): buildConnector.connector => {
  // A connection that resumes the session of an earlier one is not shown any certificate, so each begins anew.
  const connect = connecting({ rejectUnauthorized: false, maxCachedSessions: 0 });
  return (options, callback) =>
    connect(options, (error, socket) => {
      if (error !== null) return callback(error, null);
      const shown = socket instanceof TLSSocket ? socket.getPeerCertificate().fingerprint256 : undefined;
      if (shown !== undefined && shown === certificate) return callback(null, socket);
      socket.destroy();
      return callback(
        Object.assign(new Error("The server shows a certificate that is not trusted."), {
          code: untrusted,
          certificate: shown,
        }),
        null,
      );
    });
};

/** The clients that connect as `connecting` says, and the one for addresses that someone typed in. */
const make = Effect.fnUntraced(function* (connecting: Connecting) {
  const scope = yield* Effect.scope;
  // One client for each certificate that is trusted, as long as the process runs: there are as many as servers.
  const pinned = yield* Cache.make({
    lookup: (certificate: Fingerprint | null) => clientOf({ connect: pinnedTo(certificate, connecting) }, scope),
    capacity: Number.MAX_SAFE_INTEGER,
  });
  const { admits } = yield* Reach;
  return Http.of({
    verifying: yield* clientOf({ connect: connecting({ rejectUnauthorized: true }) }, scope),
    outward: yield* clientOf({ connect: connector(admits) }, scope),
    pinned: (certificate) =>
      HttpClient.makeWith(
        (request) =>
          Effect.flatMap(request, (sent) =>
            Effect.flatMap(Cache.get(pinned, certificate), (client) => client.execute(sent)),
          ),
        (request: HttpClientRequest.HttpClientRequest) => Effect.succeed(request),
      ),
  });
});

/** The clients of wsctl's own drivers, which reach the servers that staff set up, wherever they are. */
export const layer = Layer.effect(Http, make(buildConnector));

/**
 * The clients of plugins, each of which goes only where `Reach` admits, as
 * addresses that someone typed in do: a plugin runs with the rights of wsctl,
 * and what it may reach is for wsctl to decide.
 */
export const guarded = Layer.effect(
  Http,
  Effect.flatMap(Reach, ({ admits }) => make((options) => connector(admits, options))),
);
