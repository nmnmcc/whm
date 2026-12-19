import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import { banktransfer } from "#server/modules/gateways/BankTransfer";

import { failureOf, payable } from "../../support/gateways.ts";

describe("Bank transfer", () => {
  it.effect("shows what the operator wrote, in every language that it is written in", () =>
    Effect.gen(function* () {
      const { open } = yield* banktransfer;
      const instructions = { en: "IBAN DE00 1234\nBIC <XXXX>", ja: "普通預金 1234567" };
      const gateway = yield* open({ instructions });
      assert.deepStrictEqual(yield* gateway.checkout(payable), { _tag: "Instructions", text: instructions });
      assert.hasAllKeys(gateway, ["checkout"]);
    }),
  );

  it.effect("does not open without instructions", () =>
    Effect.gen(function* () {
      const { open } = yield* banktransfer;
      assert.strictEqual((yield* failureOf(open({ instructions: {} }))).reason, "Refused");
    }),
  );
});
