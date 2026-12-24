import { assert, it } from "@effect/vitest";
import { Array, Option, String } from "effect";

import { Amount } from "#domain/Amount";
import { codeOf, copied, grouped, isWrongIban } from "#domain/BankTransfers";
import { CurrencyCode } from "#domain/Text";

const payee = { holder: "Aoi Hosting", number: "de02 1203 0000 0000 2020 51", bank: "", bic: "byladem1 001" };
const euros = (cents: number) => ({
  amount: Amount.make(cents),
  currency: { code: CurrencyCode.make("EUR"), decimals: 2 },
});

it("have the number of an account as people read it, and as a bank takes it", () => {
  assert.strictEqual(grouped("de021203 00000000202051"), "DE02 1203 0000 0000 2020 51");
  assert.strictEqual(copied("DE02 1203 0000 0000 2020 51"), "DE02120300000000202051");
  // What is no IBAN is written as its country writes it.
  assert.strictEqual(grouped("普通 1234567"), "普通 1234567");
  assert.strictEqual(copied("12-34-56 12345678"), "12-34-56 12345678");
});

it("go to no IBAN with a wrong digit", () => {
  assert.isTrue(isWrongIban("DE02 1203 0000 0000 2020 52"));
  assert.isTrue(isWrongIban("DE02 1203"));
  assert.isFalse(isWrongIban("DE02 1203 0000 0000 2020 51"));
  assert.isFalse(isWrongIban("12-34-56 12345678"));
});

it("have a code in euros to an IBAN, with nothing in it that is longer than banks read", () => {
  const sent = { payee, amount: euros(100_005), reference: "INV-7, INV-8" };
  assert.deepStrictEqual(
    Option.map(codeOf(sent), String.split("\n")),
    Option.some([
      "BCD",
      "002",
      "1",
      "SCT",
      "BYLADEM1001",
      "Aoi Hosting",
      "DE02120300000000202051",
      "EUR1000.05",
      "",
      "",
      "INV-7, INV-8",
    ]),
  );
  const long = codeOf({
    payee: { ...payee, holder: String.repeat(90)("é") },
    amount: euros(1),
    reference: String.repeat(200)("8"),
  });
  const lines = Option.match(long, { onNone: () => Array.empty<string>(), onSome: String.split("\n") });
  assert.deepStrictEqual(Array.map(lines, String.length), [3, 3, 1, 3, 11, 70, 22, 7, 0, 0, 140]);

  const dollars = { amount: Amount.make(100), currency: { code: CurrencyCode.make("USD"), decimals: 2 } };
  assert.isTrue(Option.isNone(codeOf({ ...sent, amount: dollars })));
  assert.isTrue(Option.isNone(codeOf({ ...sent, payee: { ...payee, number: "1234567" } })));
  assert.isTrue(Option.isNone(codeOf({ ...sent, payee: null })));
});
