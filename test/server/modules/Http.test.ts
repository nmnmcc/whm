// oxlint-disable-next-line effecttsgo/node-builtin-import -- A panel speaks TLS, which Effect does not serve.
import { createServer } from "node:https";

import { NodeHttpClient, NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Ref, Schema, Struct } from "effect";
import { HttpClientRequest, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { IpNetwork } from "effect/net";

import { exchange, Http } from "#server/modules/Http";
import * as Undici from "#server/modules/Undici";
import { Reach } from "#server/security/Reach";

import { selfSigned } from "../../support/tls.ts";

/** A server on this machine that answers "yes" with a certificate that it signed itself. */
const fresh = Effect.acquireRelease(
  Effect.callback<ReturnType<typeof createServer>>((resume) => {
    const server = createServer(selfSigned("localhost"), (_, response) => response.end("yes"));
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
  Layer.provide(Layer.succeed(Reach, Reach.within([]))),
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

  test.effect("check a certificate only where they are to", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { trusting, verifying } = yield* Http;
        const request = HttpClientRequest.get(`https://localhost:${yield* portOf(yield* fresh)}/`);
        const { text } = yield* exchange(trusting, request);
        const { detail } = yield* Effect.flip(exchange(verifying, request));
        assert.deepStrictEqual(
          { text, detail },
          {
            text: "yes",
            detail: "The connection failed (DEPTH_ZERO_SELF_SIGNED_CERT).",
          },
        );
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
