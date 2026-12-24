import { assert, layer } from "@effect/vitest";
import { database, failureOf, open, problemsOf } from "@nmnmcc/wsctl/plugin/testing";
import { Effect } from "effect";

import transfer, { banktransfer } from "../src/index.ts";

layer(database())("Bank transfer", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(transfer), []);
  });

  it.effect(
    "tells where the money goes, and what else the operator wrote in every language that it is written in",
    () =>
      Effect.gen(function* () {
        const instructions = { en: "One transfer for each invoice", ja: "請求書ごとにお振り込みください" };
        const account = { holder: "Aoi Hosting", bank: "みずほ銀行 渋谷支店", bic: "" };
        const { opened } = yield* open(banktransfer, { ...account, account: "普通 1234567", instructions });
        assert.deepStrictEqual(opened, {
          instructions: { payee: { ...account, number: "普通 1234567" }, text: instructions },
        });
      }),
  );

  it.effect("does not open without an account", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        (yield* failureOf(
          open(banktransfer, { holder: "Aoi Hosting", account: "", bank: "", bic: "", instructions: {} }),
        )).reason,
        "Refused",
      );
    }),
  );
});
