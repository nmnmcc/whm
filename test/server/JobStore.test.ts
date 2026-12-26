import { assert, layer } from "@effect/vitest";
import { Cause, Effect, Exit, Redacted } from "effect";

import { CustomerId, MailId } from "#domain/Ids";
import type { Job } from "#domain/Job";
import { Email } from "#domain/Text";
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

  test.effect("name the records and addresses that they are about, and nothing else of what they say", () =>
    Effect.gen(function* () {
      const id = MailId.make("01948a3e-0000-7000-8000-000000000001");
      const customerId = CustomerId.make("01948a3e-0000-7000-8000-000000000002");
      const other = CustomerId.make("01948a3e-0000-7000-8000-000000000003");
      const link = `https://example.com/reset/${customerId}?for=zenobia@example.com`;
      const recipient = { _tag: "Addresses", customerId, to: [Email.make("zenobia@example.com")] } as const;
      const job: Job = {
        _tag: "Mail",
        id,
        recipient,
        message: { _tag: "ResetPassword", link: Redacted.make(link), until: World.soon, from: null },
      };
      const stored = yield* JobStore.seal(job);
      assert.deepStrictEqual(stored.names, [id, customerId, "zenobia@example.com"]);

      const redirected = yield* JobStore.redirect(stored.job, customerId, other);
      assert.deepStrictEqual(redirected.names, [id, other, "zenobia@example.com"]);
      const opened = yield* JobStore.open(redirected.job);
      assert.deepStrictEqual(opened, { ...job, recipient: { ...recipient, customerId: other } });
    }),
  );
});
