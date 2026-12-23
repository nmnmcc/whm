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
import { Http, untrusted, Visited } from "./Http.ts";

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

/** The clients that connect as `connecting` says. */
const make = Effect.fnUntraced(function* (connecting: Connecting) {
  const scope = yield* Effect.scope;
  // One client for each certificate that is trusted, as long as the process runs: there are as many as servers.
  const pinned = yield* Cache.make({
    lookup: (certificate: Fingerprint | null) => clientOf({ connect: pinnedTo(certificate, connecting) }, scope),
    capacity: Number.MAX_SAFE_INTEGER,
  });
  return {
    verifying: Effect.succeed(yield* clientOf({ connect: connecting({ rejectUnauthorized: true }) }, scope)),
    pinned: (certificate: Fingerprint | null) => Cache.get(pinned, certificate),
  };
});

/**
 * The clients of every driver, which all come from plugins. A plugin runs with
 * the rights of wsctl, and what it may reach is for wsctl to decide: the
 * server that staff have set up while it is asked about that, and else only
 * what `Reach` admits, as with addresses that someone typed in.
 */
export const layer = Layer.effect(
  Http,
  Effect.gen(function* () {
    const { admits } = yield* Reach;
    const scope = yield* Effect.scope;
    const anywhere = yield* make(buildConnector);
    const admitted = yield* make((options) => connector(admits, options));
    /** Decides for each request, as one may lead on to another. */
    const deciding = (clientIn: (clients: typeof anywhere) => Effect.Effect<HttpClient.HttpClient>) =>
      HttpClient.makeWith(
        Effect.fnUntraced(function* <E, R>(request: Effect.Effect<HttpClientRequest.HttpClientRequest, E, R>) {
          const sent = yield* request;
          const visited = yield* Visited;
          const isVisited = visited !== null && URL.parse(sent.url)?.hostname === visited;
          const client = yield* clientIn(isVisited ? anywhere : admitted);
          return yield* client.execute(sent);
        }),
        (request: HttpClientRequest.HttpClientRequest) => Effect.succeed(request),
      );
    return {
      verifying: deciding(({ verifying }) => verifying),
      pinned: (certificate) => deciding(({ pinned }) => pinned(certificate)),
      outward: yield* clientOf({ connect: connector(admits) }, scope),
    };
  }),
);
