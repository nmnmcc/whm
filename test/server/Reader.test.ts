import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { remembering } from "#server/http/Reader";

layer(Layer.empty, { excludeTestServices: true })("Preference cookies", (test) => {
  test.effect("are sent only over secure connections", () =>
    Effect.gen(function* () {
      const request = HttpServerRequest.fromWeb(new Request("https://my.example.com/?language=de"));
      const response = yield* remembering(request, HttpServerResponse.empty());
      const cookie = HttpServerResponse.toWeb(response).headers.get("set-cookie") ?? "";
      assert.include(cookie, "wsctl_language=de");
      assert.include(cookie, "Secure");
    }),
  );
});
