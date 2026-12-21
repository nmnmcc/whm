// oxlint-disable-next-line effecttsgo/node-builtin-import -- A certificate is read as Node.js reads it.
import { X509Certificate } from "node:crypto";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- A panel speaks TLS, which Effect does not serve.
import { createServer } from "node:https";

import { NodeHttpClient } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Schema, Struct } from "effect";
import { HttpClientRequest } from "effect/http";

import { Fingerprint } from "#domain/Servers";
import { exchange, Http } from "#server/modules/Http";
import * as Undici from "#server/modules/Undici";

import { selfSigned } from "../../support/tls.ts";

const signed = selfSigned("localhost");
const fingerprint = Fingerprint.make(new X509Certificate(signed.cert).fingerprint256);

/** A server on this machine that answers "yes" with a certificate that it signed itself. */
const fresh = Effect.acquireRelease(
  Effect.callback<ReturnType<typeof createServer>>((resume) => {
    const server = createServer(signed, (_, response) => response.end("yes"));
    server.listen(0, "127.0.0.1", () => resume(Effect.succeed(server)));
  }),
  (server) =>
    Effect.callback<void>((resume) => {
      server.close(() => resume(Effect.void));
    }),
);

const port = (server: ReturnType<typeof createServer>) =>
  Effect.map(Schema.decodeUnknownEffect(Schema.Struct({ port: Schema.Int }))(server.address()), Struct.get("port"));

// Another part of the program has a client of its own, which neither of these may be.
const clients = Undici.layer.pipe(Layer.provideMerge(NodeHttpClient.layerUndici));

layer(clients, { excludeTestServices: true })("Requests to other systems", (test) => {
  test.effect("say why there was no connection, and not which address was asked", () =>
    Effect.gen(function* () {
      const { verifying } = yield* Http;
      // Nothing listens on this port.
      const request = HttpClientRequest.get("http://127.0.0.1:1/api?key=secret");
      const { detail, reason } = yield* Effect.flip(exchange(verifying, request));
      assert.deepStrictEqual(
        { detail, reason },
        { reason: "Unreachable", detail: "The connection failed (ECONNREFUSED)." },
      );
    }),
  );

  test.effect("take a certificate that is not valid only where it is the one that is trusted", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { pinned, verifying } = yield* Http;
        const request = HttpClientRequest.get(`https://localhost:${yield* port(yield* fresh)}/`);
        const { text } = yield* exchange(pinned(fingerprint), request);
        const { detail } = yield* Effect.flip(exchange(verifying, request));
        const other = Fingerprint.make(Array.join(Array.replicate("AB", 32), ":"));
        const unknown = yield* Effect.flip(exchange(pinned(other), request));
        const untrusted = yield* Effect.flip(exchange(pinned(null), request));
        assert.deepStrictEqual(
          { text, detail },
          { text: "yes", detail: "The connection failed (DEPTH_ZERO_SELF_SIGNED_CERT)." },
        );
        for (const { certificate, detail: told, reason } of [unknown, untrusted]) {
          assert.deepStrictEqual(
            { certificate, told, reason },
            {
              certificate: fingerprint,
              told: `The server shows a certificate that is not trusted, with the SHA-256 fingerprint ${fingerprint}.`,
              reason: "Unreachable",
            },
          );
        }
      }),
    ),
  );
});
