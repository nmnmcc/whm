import { NodeSocketServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";

import { HostName } from "#domain/Text";
import { dialing } from "#server/modules/Dialing";

import { simulate } from "../../support/http.ts";
import { selfSigned } from "../../support/tls.ts";

const here = HostName.make("127.0.0.1");
const status = new URL("https://one.example.net/status.json");

/** A server that tells something about itself. */
const telling = (body: string, code = 200) =>
  Effect.gen(function* () {
    const { http, received } = yield* simulate(() => ({ status: code, body }));
    const probe = yield* Effect.provide(dialing, yield* Layer.build(http));
    return { ask: (verified: boolean) => probe.vitals(status, { verified, fingerprint: null }), received };
  });

layer(Layer.empty, { excludeTestServices: true, timeout: "30 seconds" })("Asking servers how they are", (test) => {
  test.effect("finds out whether something takes connections", () =>
    Effect.gen(function* () {
      const { http } = yield* simulate(() => ({ body: "" }));
      const { isAnswering } = yield* Effect.provide(dialing, yield* Layer.build(http));
      const { address } = yield* NodeSocketServer.make({ host: here, port: 0 });
      assert.isTrue(address._tag !== "UnixPathAddress" && (yield* isAnswering(here, address.port)));
      // Nothing listens on this port.
      assert.isFalse(yield* isAnswering(here, 1));
    }),
  );

  test.effect("says how far one comes, and which certificate is shown", () =>
    Effect.gen(function* () {
      const { http } = yield* simulate(() => ({ body: "" }));
      const { knock } = yield* Effect.provide(dialing, yield* Layer.build(http));
      const secure = yield* NodeSocketServer.makeTls({ ...selfSigned("two.example.net"), host: here, port: 0 });
      const open = yield* NodeSocketServer.make({ host: here, port: 0 });
      const portOf = ({ address }: typeof open) => ("port" in address ? address.port : 0);

      const { address, certificate, trouble } = yield* knock(here, portOf(secure));
      assert.strictEqual(address, here);
      assert.isNull(trouble);
      assert.strictEqual(certificate?.issuer, "two.example.net");
      assert.strictEqual(certificate?.problem, "DEPTH_ZERO_SELF_SIGNED_CERT");

      const nobody = yield* knock(here, 1);
      assert.deepStrictEqual(nobody.trouble, { step: "connect", detail: "ECONNREFUSED" });
      const nowhere = yield* knock(HostName.make("nowhere.invalid"), 443);
      assert.strictEqual(nowhere.trouble?.step, "resolve");
      assert.isNull(nowhere.address);
    }),
  );

  test.effect("reads the load, and since when a server runs", () =>
    Effect.gen(function* () {
      const { ask, received } = yield* telling('{"load": 0.42, "uptime": 86400.5}');
      const { load, startedAt } = yield* ask(false);
      assert.strictEqual(load, 0.42);
      const uptime = DateTime.toEpochMillis(yield* DateTime.now) - DateTime.toEpochMillis(startedAt);
      assert.closeTo(uptime, 86_400_500, 5000);
      const [request] = yield* received;
      assert.strictEqual(request?.url.href, status.href);
      assert.isFalse(request?.isVerified);
    }),
  );

  test.effect("reads how much of the storage is taken, if a server tells it", () =>
    Effect.gen(function* () {
      const { ask } = yield* telling('{"load": 0.42, "uptime": 1, "storage": {"used": 1400000, "size": 4000000}}');
      assert.deepStrictEqual((yield* ask(false)).storage, { used: 1_400_000, size: 4_000_000 });
      const { ask: another } = yield* telling('{"load": 0.42, "uptime": 1}');
      assert.isNull((yield* another(false)).storage);
    }),
  );

  test.effect("believes no answer that makes no sense", () =>
    Effect.gen(function* () {
      const answers = [
        telling("<html>"),
        telling('{"load": -1, "uptime": 5}'),
        telling('{"load": 1}'),
        telling('{"load": 1, "uptime": 5}', 404),
      ];
      yield* Effect.forEach(answers, (made) =>
        Effect.gen(function* () {
          const { ask } = yield* made;
          assert.strictEqual((yield* Effect.flip(ask(true))).reason, "Unreachable");
        }),
      );
    }),
  );
});
