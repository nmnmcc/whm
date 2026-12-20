import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, pipe, String } from "effect";

import { Amount, sumAll } from "#domain/Amount";
import { CurrencyCode } from "#domain/Text";
import type { InvoiceStatus } from "#domain/Vocabulary";
import { document } from "#localization/catalogs/en/document";
import { vocabulary } from "#localization/catalogs/en/vocabulary";
import * as Format from "#localization/Format";
import { settlementOf } from "#localization/Sums";

const total = Amount.make(238_00);
const format = Format.make({ language: "en", region: null, timeZone: DateTime.zoneMakeNamedUnsafe("UTC") });

/**
 * What stands below the total of an invoice, given its payments and refunds, what came from the credit, and what a
 * credit note took back and a debit note added.
 */
const below = (status: InvoiceStatus, payments: ReadonlyArray<number>, credit = 0, returned = 0, added = 0) => {
  const amounts = Array.map(payments, (amount) => ({
    kind: amount < 0 ? ("refund" as const) : ("payment" as const),
    amount: Amount.make(amount),
  }));
  const rows = settlementOf(
    {
      total,
      status,
      corrections: Array.filter(
        [
          { kind: "credit_note", number: "CN-1", total: Amount.make(returned) },
          { kind: "debit_note", number: "DN-1", total: Amount.make(added) },
        ] as const,
        (correction) => correction.total > 0,
      ),
      payments: amounts,
      paid: sumAll(Array.map(amounts, ({ amount }) => amount)),
      credit: Amount.make(credit),
      currency: { code: CurrencyCode.make("EUR"), decimals: 2 },
    },
    { format, messages: { document, vocabulary } },
  );
  return Array.map(rows, ({ label, value }) => pipe(`${label} ${value}`, String.replace("€", "")));
};

describe("Below the total of an invoice", () => {
  it("stands nothing as long as nothing was paid", () => {
    assert.deepStrictEqual(below("unpaid", []), []);
    assert.deepStrictEqual(below("draft", []), []);
    assert.deepStrictEqual(below("cancelled", []), []);
  });

  it("stands what was paid and what is left", () => {
    assert.deepStrictEqual(below("unpaid", [100_00]), ["Paid -100.00", "Balance due 138.00"]);
    assert.deepStrictEqual(below("paid", [188_00], 50_00), [
      "Paid -188.00",
      "Paid from credit -50.00",
      "Balance due 0.00",
    ]);
    // Someone has paid too much.
    assert.deepStrictEqual(below("paid", [250_00], -12_00), [
      "Paid -250.00",
      "Added to credit 12.00",
      "Balance due 0.00",
    ]);
  });

  it("stands what was given back, for which nobody owes anything", () => {
    assert.deepStrictEqual(below("paid", [238_00, -138_00], 0, 138_00), [
      "Credit note CN-1 -138.00",
      "Paid -238.00",
      "Refunded 138.00",
      "Balance due 0.00",
    ]);
    assert.deepStrictEqual(below("paid", [238_00], -138_00, 138_00), [
      "Credit note CN-1 -138.00",
      "Paid -238.00",
      "Added to credit 138.00",
      "Balance due 0.00",
    ]);
    assert.deepStrictEqual(below("refunded", [188_00, -188_00], 0, 238_00), [
      "Credit note CN-1 -238.00",
      "Paid -188.00",
      "Refunded 188.00",
      "Balance due 0.00",
    ]);
  });

  it("stands what was added, which is to be paid as well", () => {
    assert.deepStrictEqual(below("unpaid", [], 0, 0, 12_00), ["Debit note DN-1 12.00", "Balance due 250.00"]);
    assert.deepStrictEqual(below("unpaid", [238_00], 0, 0, 12_00), [
      "Debit note DN-1 12.00",
      "Paid -238.00",
      "Balance due 12.00",
    ]);
  });

  it("stands what became credit when it was withdrawn", () => {
    assert.deepStrictEqual(below("cancelled", [100_00], -100_00, 238_00), [
      "Credit note CN-1 -238.00",
      "Paid -100.00",
      "Added to credit 100.00",
    ]);
  });
});
