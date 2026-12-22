import { assert, describe as group, it } from "@effect/vitest";
import { Array, Result, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { describe, netOf, type Source } from "#domain/Electronic";
import { LeitwegId } from "#domain/LeitwegId";
import { ParticipantId } from "#domain/Peppol";
import * as Rate from "#domain/Rate";

import { sample, taxedAt } from "../support/einvoice.ts";

const money = (amount: number) => Amount.Amount.make(amount);
const day = (text: string) => CalendarDate.make(text);

const refusal = (source: Source) => Result.match(describe(source), { onFailure: String, onSuccess: () => "" });

group("Leitweg-IDs", () => {
  it("have check digits after ISO/IEC 7064 MOD 97-10", () => {
    const isRight = Schema.is(LeitwegId);
    assert.deepStrictEqual(
      Array.map(
        ["04011000-1234512345-06", "04000000-FHBXLAND-82", "04011000-1234512345-07", "04011000-1234512345", "04-1-06"],
        isRight,
      ),
      [true, true, false, false, false],
    );
  });

  it("are written in capitals", () => {
    assert.deepStrictEqual(
      Schema.decodeResult(LeitwegId)("04000000-fhbxland-82"),
      Result.succeed(LeitwegId.make("04000000-FHBXLAND-82")),
    );
  });

  it("are checked where they name a participant of Peppol", () => {
    const isRight = Schema.is(ParticipantId);
    assert.isTrue(isRight({ scheme: "0204", value: "04011000-1234512345-06" }));
    assert.isFalse(isRight({ scheme: "0204", value: "04011000-1234512345-07" }));
    assert.isTrue(isRight({ scheme: "9930", value: "DE123456789" }));
    assert.isFalse(isRight({ scheme: "EM", value: "billing@example.com" }));
  });
});

group("A description", () => {
  const invoice = sample("xrechnung", "invoice");

  it("is refused where the standard has no words for what wsctl charged", () => {
    assert.strictEqual(
      refusal({ ...invoice, policy: { ...invoice.policy, tax2: { name: {}, rate: Rate.Rate.make(5000) } } }),
      "einvoice_second_tax",
    );
    assert.strictEqual(refusal({ ...invoice, currency: { ...invoice.currency, decimals: 3 } }), "einvoice_currency");
    assert.strictEqual(refusal({ ...invoice, untaxed: { category: null, reason: "" } }), "einvoice_untaxed_category");
  });

  it("is refused where it would break a rule of EN 16931", () => {
    assert.strictEqual(
      refusal({ ...invoice, seller: { ...invoice.seller, address: null } }),
      "einvoice_seller_address",
    );
    // That the operator is in the trade register does not help.
    assert.strictEqual(
      refusal({
        ...invoice,
        seller: { ...invoice.seller, registration: "HRB 12345" },
        untaxed: { category: "O", reason: "Not taxable here" },
      }),
      "einvoice_untaxed_mixed",
    );
    const outside: Source = {
      ...invoice,
      format: "facturx",
      policy: taxedAt(0),
      untaxed: { category: "O", reason: "Not taxable here" },
    };
    assert.strictEqual(refusal(outside), "einvoice_seller_identity");
    assert.strictEqual(refusal({ ...outside, seller: { ...outside.seller, registration: "HRB 12345" } }), "");
  });

  it("is refused where it would break a rule of XRechnung or of Peppol", () => {
    assert.strictEqual(
      refusal({ ...invoice, buyer: { ...invoice.buyer, leitwegId: null } }),
      "einvoice_buyer_reference",
    );
    assert.strictEqual(
      refusal({ ...invoice, seller: { ...invoice.seller, contact: { ...invoice.seller.contact, phone: "" } } }),
      "einvoice_seller_contact",
    );
    assert.strictEqual(
      refusal({ ...invoice, payment: { gateway: "banktransfer", account: "", bic: "" } }),
      "einvoice_payment",
    );
    const peppol = sample("peppol", "invoice");
    assert.strictEqual(refusal({ ...peppol, buyer: { ...peppol.buyer, peppolId: null } }), "einvoice_buyer_peppol");
    assert.strictEqual(refusal({ ...peppol, seller: { ...peppol.seller, peppolId: null } }), "einvoice_seller_peppol");
    // Factur-X asks for nothing beyond the standard.
    assert.strictEqual(refusal({ ...invoice, format: "facturx", buyer: { ...invoice.buyer, leitwegId: null } }), "");
  });

  it("has the net amounts of prices that contain the tax, which add up", () => {
    const description = Result.getOrThrow(
      describe({
        ...invoice,
        policy: taxedAt(19, { inclusive: true }),
        lines: [
          { description: "A", amount: money(1000), taxable: true, attributes: [], period: null },
          { description: "B", amount: money(500), taxable: true, attributes: [], period: null },
          { description: "C", amount: money(300), taxable: false, attributes: [], period: null },
        ],
        totals: { subtotal: money(1561), tax1: money(239), tax2: money(0), total: money(1800) },
      }),
    );
    assert.deepStrictEqual(Array.map(description.lines, Struct.get("net")), [841, 420, 300]);
    assert.strictEqual(netOf(description), 1561);
  });

  it("names the last day that a line pays for, and no period that has no day", () => {
    const description = Result.getOrThrow(
      describe({
        ...invoice,
        lines: [
          {
            description: "Hosting",
            amount: money(1000),
            taxable: true,
            attributes: [],
            period: { start: day("2026-12-01"), end: day("2027-01-01") },
          },
          {
            description: "Setup",
            amount: money(1200),
            taxable: false,
            attributes: [],
            period: { start: day("2026-12-01"), end: day("2026-12-01") },
          },
        ],
        totals: { subtotal: money(2200), tax1: money(190), tax2: money(0), total: money(2390) },
      }),
    );
    assert.deepStrictEqual(Array.map(description.lines, Struct.get("period")), [
      { start: "2026-12-01", end: "2026-12-31" },
      null,
    ]);
  });

  it("of a credit note has nothing to pay by a day, and refers to its invoice", () => {
    const description = Result.getOrThrow(describe(sample("peppol", "credit_note")));
    assert.strictEqual(description.type, "381");
    assert.isNull(description.dueOn);
    assert.strictEqual(description.payment?.means, "1");
    assert.deepStrictEqual(description.preceding?.number, "RE-2026-0001");
  });
});
