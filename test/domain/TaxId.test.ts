import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Struct } from "effect";

import { confirmed, read } from "#domain/TaxId";

const parts = (text: string) =>
  Option.getOrNull(Option.map(read(text), Struct.pick(["prefix", "digits", "country", "authority"])));

const isConfirmed = (taxId: string) => Option.isSome(confirmed({ taxId, confirmedTaxId: "DE123456789" }));

describe("A tax number", () => {
  it("is read however it is written, and tells where it belongs", () => {
    assert.deepStrictEqual<unknown>(
      Array.map(["de 123.456-789", "EL123456789", "GB 999 9999 73", "xi123456789"], parts),
      [
        { prefix: "DE", digits: "123456789", country: "DE", authority: "vies" },
        { prefix: "EL", digits: "123456789", country: "GR", authority: "vies" },
        { prefix: "GB", digits: "999999973", country: "GB", authority: "hmrc" },
        { prefix: "XI", digits: "123456789", country: "GB", authority: "vies" },
      ],
    );
  });

  it("that no authority can be asked about is none of them", () => {
    assert.deepStrictEqual(
      Array.filter(["", "123456789", "12.345.678/0001-90", "US12-3456789", "DE", "DE1234567890123"], (text) =>
        Option.isSome(read(text)),
      ),
      [],
    );
  });

  it("is not confirmed any more as soon as it is another one", () => {
    assert.deepStrictEqual(Array.map(["DE 123 456 789", "DE123456788", ""], isConfirmed), [true, false, false]);
  });
});
