/** Tables of banks from several countries come to the same as what other files say. */
import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Schema, String, Struct } from "effect";

import { StatementLayout } from "#domain/BankEntries";
import { read as readFile } from "#server/bank/Files";
import * as Sheet from "#server/bank/Sheet";

const lines = (...all: ReadonlyArray<string>) => Array.join(all, "\r\n");
const encoder = new TextEncoder();

const sheetIn = Effect.fnUntraced(function* (bytes: Uint8Array, country: string | null) {
  const file = yield* readFile(bytes, country);
  return file._tag === "Sheet" ? file.sheet : yield* Effect.die("No table");
});

/** What comes of a file without anybody saying anything, but for the account and its currency. */
const told = Effect.fnUntraced(function* (bytes: Uint8Array, country: string | null, currency = "EUR") {
  const sheet = yield* sheetIn(bytes, country);
  const draft = Sheet.guessed(sheet, country);
  const layout = yield* Schema.decodeEffect(StatementLayout)({
    ...draft,
    account: draft.account === "" ? "1" : draft.account,
    currency: draft.currency ?? currency,
  });
  const statements = Sheet.read(sheet, layout);
  return { layout, statements, movements: Array.flatMap(statements, Struct.get("movements")) };
});
const toldText = (text: string, country: string | null = "DE") => told(encoder.encode(text), country);

const isNone = (text: string) => Effect.map(Sheet.open(text), Option.isNone);

const german = lines(
  '"Girokonto";"DE02 1203 0000 0000 2020 51"',
  '"Kontostand vom 25.12.2026:";"1.234,56 €"',
  '""',
  '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"',
  '"16.12.26";"16.12.26";"Gebucht";"KANZLEI AYDIN";"Aoi Hosting";"Rechnung 2036, 2037";"Eingang";"DE89 3704 0044 0532 0130 00";"1.026,46 €";"";"";""',
  '"17.12.26";"17.12.26";"Gebucht";"Aoi Hosting";"Stadtwerke";"Strom";"Ausgang";"AT611904300234573201";"-86,20 €";"DE98ZZZ";"M-1";"77"',
);

describe("A table of a bank", () => {
  it.effect("is read by its names and by what stands in it, below what the bank has written above it", () =>
    Effect.gen(function* () {
      const { layout, movements, statements } = yield* toldText(german);
      assert.deepStrictEqual(layout.columns, [
        "bookedOn",
        null,
        null,
        "party",
        null,
        "text",
        null,
        "partyAccount",
        "amount",
        null,
        null,
        null,
      ]);
      assert.deepStrictEqual([layout.days, layout.decimal], ["dmy", ","]);
      assert.deepStrictEqual(Array.map(statements, Struct.pick(["number", "currency"])), [
        { number: "DE02120300000000202051", currency: "EUR" },
      ]);
      assert.deepStrictEqual(
        Array.map(movements, ({ amount, bookedOn, party, partyAccount, text }) => ({
          amount,
          bookedOn,
          party,
          partyAccount,
          text,
        })),
        [
          {
            amount: 102_646,
            bookedOn: "2026-12-16",
            party: "KANZLEI AYDIN",
            partyAccount: "DE89370400440532013000",
            text: "Rechnung 2036, 2037",
          },
          {
            amount: -8620,
            bookedOn: "2026-12-17",
            party: "Aoi Hosting",
            partyAccount: "AT611904300234573201",
            text: "Strom",
          },
        ],
      );
    }),
  );

  it.effect("has what came and what went in columns of their own, in the letters of older programs", () =>
    Effect.gen(function* () {
      // 日付,摘要,お支払金額,お預り金額,差引残高 and フリコミ ヤマダハナコ, as Shift_JIS has them.
      const bytes = Uint8Array.from([
        0x93,
        0xfa,
        0x95,
        0x74,
        0x2c,
        0x93,
        0x45,
        0x97,
        0x76,
        0x2c,
        0x82,
        0xa8,
        0x8e,
        0x78,
        0x95,
        0xa5,
        0x8b,
        0xe0,
        0x8a,
        0x7a,
        0x2c,
        0x82,
        0xa8,
        0x97,
        0x61,
        0x82,
        0xe8,
        0x8b,
        0xe0,
        0x8a,
        0x7a,
        0x2c,
        0x8d,
        0xb7,
        0x88,
        0xf8,
        0x8e,
        0x63,
        0x8d,
        0x82,
        0x0d,
        0x0a,
        ...encoder.encode("2026/12/16,"),
        0x8e,
        0x52,
        0x93,
        0x63,
        ...encoder.encode(',,"12,000","112,000"\r\n2026/12/17,ATM,"3,000",,"109,000"\r\n'),
      ]);
      const { layout, movements } = yield* told(bytes, "JP", "JPY");
      assert.deepStrictEqual(layout.columns, ["bookedOn", "text", "expense", "income", null]);
      assert.deepStrictEqual(
        Array.map(movements, ({ amount, bookedOn, text }) => [bookedOn, amount, text] as const),
        [
          ["2026-12-16", 12_000, "山田"],
          ["2026-12-17", -3000, "ATM"],
        ],
      );
    }),
  );

  it.effect("says in a column beside the amount whether the money came or went", () =>
    Effect.gen(function* () {
      const { layout, movements } = yield* toldText(
        lines(
          '"Datum","Naam / Omschrijving","Rekening","Tegenrekening","Code","Af Bij","Bedrag (EUR)","Mutatiesoort","Mededelingen"',
          '"20261216","J. JANSEN","NL20INGB0001234567","NL91ABNA0417164300","GT","Bij","26,46","Online bankieren","2036"',
          '"20261217","Waterbedrijf","NL20INGB0001234567","NL86INGB0002445588","IC","Af","20,10","Incasso","Water"',
        ),
        "NL",
      );
      assert.deepStrictEqual(layout.columns, [
        "bookedOn",
        "party",
        "account",
        "partyAccount",
        null,
        "direction",
        "amount",
        null,
        "text",
      ]);
      assert.deepStrictEqual(Array.map(movements, Struct.get("amount")), [2646, -2010]);
    }),
  );

  it.effect("needs no names, and may begin with the month", () =>
    Effect.gen(function* () {
      const text = lines("12/05/2026,PAYMENT FROM ACME INC 2036,1026.46", "12/16/2026,OFFICE RENT,-900.00");
      const american = yield* toldText(text, "US");
      assert.deepStrictEqual(american.layout.columns, ["bookedOn", "text", "amount"]);
      assert.deepStrictEqual(
        Array.map(american.movements, ({ amount, bookedOn }) => [bookedOn, amount] as const),
        [
          ["2026-12-05", 102_646],
          ["2026-12-16", -90_000],
        ],
      );
      const british = yield* toldText(String.replace("12/16/2026", "16 Dec 2026")(text), "GB");
      assert.deepStrictEqual(Array.map(british.movements, Struct.get("bookedOn")), ["2026-05-12", "2026-12-16"]);
    }),
  );

  it.effect("has one statement for each account and currency in it, and counts what nobody can read", () =>
    Effect.gen(function* () {
      const sheet = yield* sheetIn(
        encoder.encode(
          lines(
            "Date;Account;Amount;Currency;Payer;Memo 1;Memo 2",
            "2026-12-16;1;(1,234.50);EUR;A;x;y",
            "2026-12-16;1;12.50-;EUR;A;;",
            "2026-12-16;1;1.2345;EUR;A;;",
            "2026-02-30;2;5.00;EUR;A;;",
            "2026-12-16;2;5.00;USD;A;;",
            "2026-12-16;2;5.00;?;A;;",
            "Total;;;;;;",
          ),
        ),
        null,
      );
      const statements = Sheet.read(
        sheet,
        yield* Schema.decodeEffect(StatementLayout)({
          columns: ["bookedOn", "account", "amount", "currency", "party", "text", "text"],
          days: "ymd",
          decimal: ".",
          account: "",
          currency: null,
        }),
      );
      assert.deepStrictEqual(
        Array.map(
          statements,
          ({ currency, movements, number, unreadable }) =>
            [
              number,
              currency,
              Array.map(movements, ({ amount, text }) => [amount, text] as const),
              unreadable,
            ] as const,
        ),
        [
          [
            "1",
            "EUR",
            [
              [-123_450, "x y"],
              [-1250, ""],
            ],
            1,
          ],
          ["2", "EUR", [], 2],
          ["2", "USD", [[500, ""]], 0],
        ],
      );
    }),
  );

  it.effect("is none without a day in it", () =>
    Effect.gen(function* () {
      assert.isTrue(yield* isNone(lines("Name;Amount", "A;5,00")));
      assert.isTrue(yield* isNone("Dear customer, nothing came on 2026-12-16"));
      assert.isTrue(yield* isNone(""));
      assert.isTrue(yield* isNone('Date;Amount\r\n2026-12-16;"5'));
    }),
  );

  it("is only read once it is known where the day and the amount are, and each only once", () => {
    const layout = { days: "ymd", decimal: ".", account: "1", currency: "EUR" };
    const isLayout = (columns: ReadonlyArray<string | null>, more = {}) =>
      Option.isSome(Schema.decodeUnknownOption(StatementLayout)({ ...layout, columns, ...more }));
    assert.isTrue(isLayout(["bookedOn", "amount", "text", "text", null]));
    assert.isTrue(isLayout(["bookedOn", "income", "expense"]));
    assert.isFalse(isLayout(["bookedOn", "income"]));
    assert.isFalse(isLayout(["amount"]));
    assert.isFalse(isLayout(["bookedOn", "amount", "amount"]));
    assert.isFalse(isLayout(["bookedOn", "amount"], { account: "" }));
    assert.isFalse(isLayout(["bookedOn", "amount"], { currency: null }));
    assert.isTrue(isLayout(["bookedOn", "amount", "account", "currency"], { account: "", currency: null }));
  });
});
