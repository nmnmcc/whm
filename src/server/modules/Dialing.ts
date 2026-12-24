/** Asks servers on the network how they are. */
import { isIP } from "node:net";
import { connect, type TLSSocket } from "node:tls";

import { NodeSocket } from "@effect/platform-node";
import { DateTime, Duration, Effect, MutableRef, Option, Schedule, Schema, Struct } from "effect";
import { HttpClientRequest } from "effect/http";

import { Fingerprint, type ShownCertificate, Storage, type TrialStep } from "#domain/Servers";
import type { HostName } from "#domain/Text";

import { issuerOf } from "./Certificates.ts";
import { clientFor, exchange, Http, isSuccess, json } from "./Http.ts";
import { unreachable } from "./ModuleError.ts";
import { type Knocked, Probe } from "./Probe.ts";

/** Who is busy for a moment is not down. Only who takes no connection again and again is. */
const patience = { schedule: Schedule.spaced("3 seconds"), times: 2 };

const Told = json(
  Schema.Struct({
    load: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
    /** In seconds. */
    uptime: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
    /** Not every server tells it. */
    storage: Schema.optionalKey(Storage),
  }),
);

/** The steps before anyone signs in, up to which one may come. */
type Reached = Exclude<TrialStep, "enter">;

const Coded = Schema.Struct({ code: Schema.String });

/** What Node.js calls the failure of a connection, or what it says about it. */
const reasonOf = (error: Error): string =>
  Option.match(Schema.decodeUnknownOption(Coded)(error), { onNone: () => error.message, onSome: Struct.get("code") });

/** What a certificate says of itself. Without one, or with one that is none, there is nothing to show. */
const shownBy = (socket: TLSSocket): Option.Option<ShownCertificate> => {
  const peer = socket.getPeerCertificate();
  // Without a certificate, the peer is an empty object.
  if (!("valid_to" in peer)) return Option.none();
  return Option.map(
    Option.all({
      validFrom: DateTime.make(peer.valid_from),
      validUntil: DateTime.make(peer.valid_to),
      fingerprint: Schema.decodeOption(Fingerprint)(peer.fingerprint256),
    }),
    ({ fingerprint, validFrom, validUntil }) => ({
      issuer: issuerOf(peer),
      validFrom: DateTime.toUtc(validFrom),
      validUntil: DateTime.toUtc(validUntil),
      fingerprint,
      problem: socket.authorized ? null : `${socket.authorizationError}`,
    }),
  );
};

/** Connects once, and says how far that came. Nothing is sent, so whoever shows a certificate need not be trusted yet. */
const knock = (host: HostName, port: number) =>
  Effect.clockWith((clock) =>
    Effect.callback<Knocked>((resume) => {
      const begun = clock.currentTimeMillisUnsafe();
      const isName = isIP(host) === 0;
      // An address that is written out is not looked up.
      const known = MutableRef.make<Pick<Knocked, "address" | "took">>({ address: isName ? null : host, took: null });
      const socket = connect({ host, port, servername: isName ? host : "", rejectUnauthorized: false });
      const ends = (step: Reached, detail: string) => {
        socket.destroy();
        resume(Effect.succeed({ ...MutableRef.get(known), certificate: null, trouble: { step, detail } }));
      };
      const reached = (): Reached => {
        const { address, took } = MutableRef.get(known);
        return address === null ? "resolve" : took === null ? "connect" : "certificate";
      };
      socket.setTimeout(Duration.toMillis("10 seconds"), () => ends(reached(), "ETIMEDOUT"));
      socket.on("lookup", (_error, address) => {
        // Where nothing was found, there is no address, whatever the types say.
        if (isIP(address) !== 0) MutableRef.update(known, (before) => ({ ...before, address }));
      });
      socket.on("connect", () => {
        const took = Math.round(clock.currentTimeMillisUnsafe() - begun);
        MutableRef.set(known, { address: socket.remoteAddress ?? host, took });
      });
      socket.on("error", (error) => ends(reached(), reasonOf(error)));
      socket.on("secureConnect", () => {
        const certificate = shownBy(socket);
        socket.end();
        resume(
          Effect.succeed(
            Option.match(certificate, {
              onNone: () => ({
                ...MutableRef.get(known),
                certificate: null,
                trouble: { step: "certificate", detail: "ERR_NO_CERTIFICATE" },
              }),
              onSome: (shown) => ({ ...MutableRef.get(known), certificate: shown, trouble: null }),
            }),
          ),
        );
      });
      return Effect.sync(() => socket.destroy());
    }),
  );

export const dialing = Effect.gen(function* () {
  const http = yield* Http;
  return Probe.of({
    knock,
    isAnswering: (host, port) =>
      NodeSocket.makeNet({ host, port }).pipe(
        Effect.flatMap(({ reader }) => reader),
        Effect.scoped,
        Effect.timeout("5 seconds"),
        Effect.retry(patience),
        Effect.isSuccess,
      ),
    vitals: (address, server) =>
      Effect.gen(function* () {
        const answer = yield* exchange(clientFor(http, server), HttpClientRequest.get(address));
        if (!isSuccess(answer)) return yield* unreachable(`The server answers with status ${answer.status}.`);
        const { load, storage = null, uptime } = yield* Told(answer);
        return { load, storage, startedAt: DateTime.subtract(yield* DateTime.now, { seconds: uptime }) };
      }),
  });
});
