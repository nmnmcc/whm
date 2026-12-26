/** Documents as they would be printed with rules that are tried, and what customers can receive of them. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Schema, String } from "effect";

import * as Amount from "#domain/Amount";
import type { Format } from "#domain/Electronic";
import type { DocumentPreview, DocumentTrial, ShownDocument } from "#domain/Preview";
import { CountryCode } from "#domain/Text";
import * as Trial from "#server/documents/Trial";
import * as EinvoiceFormats from "#server/EinvoiceFormats";
import * as Invoices from "#server/Invoices";
import { inquiry, operation } from "#server/Operation";
import * as Settings from "#server/Settings";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const rules: DocumentTrial["rules"] = {
  documentPaper: "Letter",
  documentLogoWidth: 40,
  documentHeader: { en: "Since 1999" },
  documentFooter: {},
  documentsNameAccount: true,
  documentFileName: "{{company}}-{{number}}",
};

const newest = (kind: ShownDocument["_tag"]): ShownDocument => ({ _tag: kind, id: null });

/** What is on the page. The printer of the tests writes the sheet where the outlines are. */
const sheetOn = ({ picture }: DocumentPreview) =>
  Effect.map(
    Effect.orDie(
      Schema.decodeEffect(World.Printed)(
        Array.join(
          Array.map(picture.marks, ({ outlines }) => outlines),
          "",
        ),
      ),
    ),
    ({ sheets }) => sheets[0],
  );

const raise = (name: string, amount: number) =>
  Effect.gen(function* () {
    const { id } = yield* World.addCustomer(name);
    return yield* World.onAccount(
      id,
      Invoices.raise({
        lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(amount), taxable: true }],
        due: World.begin,
      }),
    );
  });

layer(World.layer, { buildPerTest: true })("Rules for documents", (test) => {
  test.effect("are tried with the newest document of a kind or with one that was chosen, and nothing is kept", () =>
    Effect.gen(function* () {
      const root = yield* Desk.addAdmin("Root");
      const [first, second] = [yield* raise("Ada", 100), yield* raise("Lena", 200)];
      const tried = (document: ShownDocument) => Trial.tried({ document, rules }).pipe(Desk.asAdmin(root));

      const shown = yield* tried(newest("Invoice"));
      assert.deepStrictEqual(shown.document, { _tag: "Invoice", id: second.id });
      assert.deepStrictEqual(
        Array.map(shown.newest, ({ label }) => label),
        [`${second.number} · Lena`, `${first.number} · Ada`],
      );
      World.isWith(yield* sheetOn(shown), { paper: "LETTER", header: "Since 1999", number: second.number });
      assert.isTrue(String.endsWith(`${second.number}.pdf`)(shown.fileName));

      const chosen = yield* tried({ _tag: "Invoice", id: first.id });
      World.isWith(yield* sheetOn(chosen), { number: first.number });
      // There is no quote yet, so one is made up.
      const quote = yield* tried(newest("Quote"));
      assert.deepStrictEqual(quote.document, newest("Quote"));
      assert.deepStrictEqual(quote.newest, []);

      const { documentHeader } = yield* inquiry(Settings.view);
      assert.deepStrictEqual(documentHeader, {});
    }),
  );

  test.effect("show a document of a customer only to whoever may see invoices", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Root");
      const { id, number } = yield* raise("Ada", 100);
      const keeper = yield* Desk.addColleague("Kim", ["settings"]);
      const shown = yield* Trial.tried({ document: newest("Invoice"), rules }).pipe(Desk.asAdmin(keeper));
      assert.deepStrictEqual(shown.document, newest("Invoice"));
      assert.deepStrictEqual(shown.newest, []);
      assert.notStrictEqual((yield* sheetOn(shown)).number, number);
      World.isWith(
        yield* Effect.flip(Trial.tried({ document: { _tag: "Invoice", id }, rules }).pipe(Desk.asAdmin(keeper))),
        { _tag: "NotFound" },
      );
    }),
  );
});

const stateOf = (format: Format) =>
  Effect.map(inquiry(EinvoiceFormats.list), (all) =>
    Option.getOrThrow(Array.findFirst(all, (each) => each.format === format)),
  );

layer(World.layer, { buildPerTest: true })("The formats of e-invoices", (test) => {
  test.effect("say what is missing for them, and how many customers receive them", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "Beispiel GmbH", taxes: true, invoiceFormat: "xrechnung" });
      yield* World.addCustomer("Ada");
      yield* World.addCustomer("Lena", {
        receiving: { format: "facturx", leitwegId: null, reference: "", peppolId: null },
      });
      assert.deepStrictEqual(yield* stateOf("pdf"), { format: "pdf", customers: 0, lacking: [] });
      World.isWith(yield* stateOf("facturx"), { customers: 1 });
      const lacking = yield* stateOf("xrechnung");
      assert.strictEqual(lacking.customers, 1);
      assert.includeMembers([...lacking.lacking], ["companyAddress", "invoiceContact", "invoicePhone", "bankAccount"]);
      assert.include((yield* stateOf("peppol")).lacking, "accessPoint");

      yield* World.setRules({
        companyName: "Beispiel GmbH",
        companyEmail: "rechnung@beispiel.example",
        companyTaxId: "DE123456789",
        companyAddress: {
          country: CountryCode.make("DE"),
          area: "",
          locality: "Berlin",
          district: "",
          postcode: "10115",
          sortingCode: "",
          lines: ["Weg 1"],
        },
        invoiceContact: "Buchhaltung",
        invoicePhone: "+49 30 1234567",
        taxes: true,
        invoiceFormat: "xrechnung",
      });
      assert.deepStrictEqual((yield* stateOf("xrechnung")).lacking, ["bankAccount"]);
      // What waits in the draft counts, as the form beside it has it.
      const root = yield* Desk.addAdmin("Root");
      yield* operation(Settings.draft({ bankAccount: "DE02120300000000202051" })).pipe(Desk.asAdmin(root));
      assert.deepStrictEqual((yield* stateOf("xrechnung")).lacking, []);
    }),
  );
});
