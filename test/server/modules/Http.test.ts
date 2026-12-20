import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";
import { HttpClientRequest } from "effect/http";

import { exchange, Http } from "#server/modules/Http";
import * as Undici from "#server/modules/Undici";

layer(Undici.layer, { excludeTestServices: true })("Requests to other systems", (test) => {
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
});
