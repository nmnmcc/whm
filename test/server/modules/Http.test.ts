// oxlint-disable-next-line effecttsgo/node-builtin-import -- A certificate is read as Node.js reads it.
import { X509Certificate } from "node:crypto";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- A panel speaks TLS, which Effect does not serve.
import { createServer } from "node:https";

import { NodeHttpClient, NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Ref, Schema, Struct } from "effect";
import { HttpClientRequest, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { IpNetwork } from "effect/net";

import { Fingerprint } from "#domain/Servers";
import { HostName } from "#domain/Text";
import { exchange, Http, Visited } from "#server/modules/Http";
import * as Undici from "#server/modules/Undici";
import { Reach } from "#server/security/Reach";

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

const portOf = (server: ReturnType<typeof createServer>) =>
  Effect.map(Schema.decodeUnknownEffect(Schema.Struct({ port: Schema.Int }))(server.address()), Struct.get("port"));

// Another part of the program has a client of its own, which neither of these may be.
const clients = Undici.layer.pipe(
  Layer.provide(Layer.succeed(Reach, Reach.within([IpNetwork.fromStringUnsafe("127.0.0.0/8")]))),
  Layer.provideMerge(NodeHttpClient.layerUndici),
);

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
        const request = HttpClientRequest.get(`https://localhost:${yield* portOf(yield* fresh)}/`);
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

  test.effect("know a server that they trust on every connection, however soon they come again", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { pinned } = yield* Http;
        // Whoever comes again may resume the session that was agreed on, and is not shown the certificate then. The name
        // localhost would hide it: nobody answers at its first address, and the session is lost with that attempt.
        const request = HttpClientRequest.get(`https://127.0.0.1:${yield* portOf(yield* fresh)}/`, {
          headers: { connection: "close" },
        });
        const answers = yield* Effect.replicateEffect(exchange(pinned(fingerprint), request), 5);
        assert.deepStrictEqual(Array.map(answers, Struct.get("text")), Array.replicate("yes", 5));
      }),
    ),
  );
});

/** A server on this machine, and which of its pages were asked for. */
const listening = Effect.gen(function* () {
  const asked = yield* Ref.make<ReadonlyArray<string>>([]);
  yield* HttpServer.serveEffect(
    Effect.gen(function* () {
      const { url } = yield* HttpServerRequest.HttpServerRequest;
      yield* Ref.update(asked, (before) => [...before, url]);
      return url === "/away" ? HttpServerResponse.redirect("/secret") : HttpServerResponse.empty({ status: 204 });
    }),
  );
  const { address } = yield* HttpServer.HttpServer;
  assert("port" in address);
  return { port: address.port, asked: Ref.get(asked) };
});

const reaching = (networks: ReadonlyArray<string>) =>
  Layer.merge(
    Undici.layer.pipe(
      Layer.provide(
        Layer.succeed(Reach, Reach.within(Array.map(networks, (network) => IpNetwork.fromStringUnsafe(network)))),
      ),
    ),
    NodeHttpServer.layerTest,
  );

const barred = "The connection failed (the address is not one that wsctl goes to).";

layer(reaching([]), { excludeTestServices: true })("Addresses that someone typed in", (test) => {
  test.effect("do not lead into the own network, whatever they are written like", () =>
    Effect.gen(function* () {
      const { outward } = yield* Http;
      const { asked, port } = yield* listening;
      const hosts = ["127.0.0.1", "localhost", "[::1]", "2130706433", "0x7f.1", "[::ffff:127.0.0.1]", "0.0.0.0"];
      for (const host of hosts) {
        const request = HttpClientRequest.get(`http://${host}:${port}/secret`);
        const { detail } = yield* Effect.flip(exchange(outward, request));
        assert.strictEqual(detail, barred, host);
      }
      assert.deepStrictEqual(yield* asked, []);
    }),
  );
});

// A plugin runs with the rights of wsctl: what it may reach is decided by wsctl, whatever client it takes.
const closed = Undici.layer.pipe(
  Layer.provide(Layer.succeed(Reach, Reach.within([]))),
  Layer.provideMerge(NodeHttpClient.layerUndici),
);

layer(closed, { excludeTestServices: true })("The requests of drivers", (test) => {
  test.effect("do not lead into the own network, not even to a server whose certificate is trusted", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { outward, pinned, verifying } = yield* Http;
        const request = HttpClientRequest.get(`https://localhost:${yield* portOf(yield* fresh)}/`);
        for (const client of [verifying, pinned(fingerprint), outward]) {
          const { detail } = yield* Effect.flip(exchange(client, request));
          assert.strictEqual(detail, barred);
        }
      }),
    ),
  );

  test.effect("reach a server there while a panel is asked about it, and nothing else beside it", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { outward, pinned } = yield* Http;
        const port = yield* portOf(yield* fresh);
        const at = (host: string) => HttpClientRequest.get(`https://${host}:${port}/`);
        const visiting = Effect.provideService(Visited, HostName.make("127.0.0.1"));
        const { text } = yield* visiting(exchange(pinned(fingerprint), at("127.0.0.1")));
        assert.strictEqual(text, "yes");
        for (const [client, host] of [
          [pinned(fingerprint), "localhost"],
          [outward, "127.0.0.1"],
        ] as const) {
          const { detail } = yield* visiting(Effect.flip(exchange(client, at(host))));
          assert.strictEqual(detail, barred, host);
        }
        assert.strictEqual((yield* Effect.flip(exchange(pinned(fingerprint), at("127.0.0.1")))).detail, barred);
      }),
    ),
  );
});

layer(reaching(["127.0.0.0/8"]), { excludeTestServices: true })(
  "Networks that whoever runs wsctl has opened",
  (test) => {
    test.effect("are reached, and nothing that they lead on to", () =>
      Effect.gen(function* () {
        const { outward } = yield* Http;
        const { asked, port } = yield* listening;
        const at = (path: string) => HttpClientRequest.post(`http://127.0.0.1:${port}${path}`);
        assert.deepInclude(yield* exchange(outward, at("/here")), { status: 204, text: "" });
        assert.deepInclude(yield* exchange(outward, at("/away")), { status: 302 });
        assert.deepStrictEqual(yield* asked, ["/here", "/away"]);
      }),
    );
  },
);
