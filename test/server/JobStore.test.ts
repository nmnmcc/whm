import { assert, layer } from "@effect/vitest";
import { Cause, Effect, Exit, Redacted } from "effect";

import * as JobStore from "#server/JobStore";
import { Vault } from "#server/security/Vault";

import * as World from "../support/world.ts";

layer(World.layer, { buildPerTest: true })("Stored jobs", (test) => {
  test.effect("do not put decrypted values into a decoding failure", () =>
    Effect.gen(function* () {
      const sealed = yield* Vault.use((vault) =>
        vault.seal(
          "job",
          Redacted.make(
            '{"_tag":"Mail","id":123,"recipient":{"_tag":"Person","person":{"_tag":"User","id":"01948a3e-0000-7000-8000-000000000000"}},"message":{"_tag":"ResetPassword","link":"one-time-secret"}}',
          ),
        ),
      );
      const exit = yield* Effect.exit(JobStore.open(sealed));
      assert(Exit.isFailure(exit));
      if (Exit.isFailure(exit)) assert.notInclude(Cause.pretty(exit.cause), "one-time-secret");
    }),
  );
});
