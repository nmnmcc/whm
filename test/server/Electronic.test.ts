import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Result } from "effect";

import * as Amount from "#domain/Amount";
import { Described, describe, type Source } from "#domain/Electronic";
import { CurrencyCode } from "#domain/Text";
import { cii } from "#server/documents/Cii";
import { ubl } from "#server/documents/Ubl";

import { placeIn, problems, sample, taxedAt } from "../support/einvoice.ts";

const money = (amount: number) => Amount.Amount.make(amount);

/** Documents that differ from the sample where the rules differ. */
const unusual: ReadonlyArray<readonly [string, Source]> = [
  [
    "a reverse charge for a company in France, paid by card",
    {
      ...sample("peppol", "invoice"),
      policy: taxedAt(0, { reverseCharge: true }),
      taxName: "Autoliquidation",
      buyer: {
        ...sample("peppol", "invoice").buyer,
        name: "Société SA",
        taxId: "FR12345678901",
        address: { ...placeIn("FR"), city: "Paris", postcode: "75001" },
        peppolId: { scheme: "9957", value: "FR12345678901" },
        leitwegId: null,
        reference: "PO-7",
      },
      payment: { gateway: "stripe", account: "", bic: "" },
      lines: [{ description: "Server", amount: money(5000), taxable: true, period: null }],
      totals: { subtotal: money(5000), tax1: money(0), tax2: money(0), total: money(5000) },
    },
  ],
  [
    "prices that contain the tax, partly paid",
    {
      ...sample("xrechnung", "invoice"),
      policy: taxedAt(19, { inclusive: true }),
      lines: [
        { description: "A", amount: money(1000), taxable: true, period: null },
        { description: "B", amount: money(500), taxable: true, period: null },
      ],
      totals: { subtotal: money(1261), tax1: money(239), tax2: money(0), total: money(1500) },
      paid: money(500),
    },
  ],
  [
    "what is not subject to the tax, by an operator in the trade register",
    {
      ...sample("facturx", "invoice"),
      seller: { ...sample("facturx", "invoice").seller, registration: "HRB 12345" },
      policy: taxedAt(0),
      untaxed: { category: "O", reason: "Not taxable here" },
      lines: [{ description: "A", amount: money(1000), taxable: true, period: null }],
      totals: { subtotal: money(1000), tax1: money(0), tax2: money(0), total: money(1000) },
    },
  ],
  [
    "an exemption in a currency without decimals, transferred to an account that is no IBAN",
    {
      ...sample("facturx", "invoice"),
      currency: { code: CurrencyCode.make("JPY"), decimals: 0 },
      seller: {
        ...sample("facturx", "invoice").seller,
        address: { ...placeIn("JP"), city: "Tokyo", postcode: "100-0001" },
      },
      buyer: {
        ...sample("facturx", "invoice").buyer,
        address: { ...placeIn("JP"), city: "Osaka", postcode: "530-0001" },
      },
      payment: { gateway: null, account: "1234567", bic: "" },
      policy: taxedAt(0),
      lines: [{ description: "A", amount: money(1000), taxable: false, period: null }],
      totals: { subtotal: money(1000), tax1: money(0), tax2: money(0), total: money(1000) },
    },
  ],
];

const documents: ReadonlyArray<readonly [string, Source]> = [
  ...Array.flatMap(Described.literals, (format) =>
    Array.map(
      ["invoice", "credit_note", "debit_note"] as const,
      (kind) => [`${format} ${kind}`, sample(format, kind)] as const,
    ),
  ),
  ...unusual,
];

layer(NodeServices.layer, { timeout: "120 seconds" })("Electronic invoices", (it) => {
  for (const [name, source] of documents) {
    it.effect(`pass every schema and rule as ${name}`, () =>
      Effect.gen(function* () {
        const description = Result.getOrThrow(describe(source));
        const { format, type } = description;
        assert.deepStrictEqual(yield* problems(ubl(description), { format, syntax: "ubl", type }), []);
        assert.deepStrictEqual(yield* problems(cii(description), { format, syntax: "cii", type }), []);
      }).pipe(Effect.scoped),
    );
  }
});
