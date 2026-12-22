import { assert, layer } from "@effect/vitest";
import { computer, database, failureOf, open, payable, problemsOf } from "@nmnmcc/wsctl/plugin/testing";
import { Effect } from "effect";

import transfer, { banktransfer } from "../src/index.ts";

layer(database())("Bank transfer", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(transfer), []);
  });

  it.effect("shows what the operator wrote, in every language that it is written in", () =>
    Effect.gen(function* () {
      const instructions = { en: "IBAN DE00 1234\nBIC <XXXX>", ja: "普通預金 1234567" };
      const { opened } = yield* open(banktransfer, { instructions });
      assert.deepStrictEqual(yield* opened.checkout(payable, computer), { _tag: "Instructions", text: instructions });
      assert.hasAllKeys(opened, ["checkout"]);
    }),
  );

  it.effect("does not open without instructions", () =>
    Effect.gen(function* () {
      assert.strictEqual((yield* failureOf(open(banktransfer, { instructions: {} }))).reason, "Refused");
    }),
  );
});
