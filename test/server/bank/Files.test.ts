/** What banks write, each in its own way, comes to the same: who paid, how much, when and for what. */
import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, pipe, String, Struct } from "effect";

import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import { read } from "#server/bank/Files";

const encoder = new TextEncoder();
const readText = Effect.fnUntraced(function* (text: string) {
  const file = yield* read(encoder.encode(text), "DE");
  return file._tag === "Statements" ? file : yield* Effect.die("A table");
});
const only = Effect.fnUntraced(function* (text: string) {
  const { format, statements } = yield* readText(text);
  assert.strictEqual(statements.length, 1);
  return { format, ...(yield* Effect.fromOption(Array.head(statements))) };
});
const day = (date: string) => Option.some(CalendarDate.make(date));

const entry = (content: string, sign = "CRDT") =>
  `<Ntry><Amt Ccy="EUR">26.46</Amt><CdtDbtInd>${sign}</CdtDbtInd><Sts>BOOK</Sts>
    <BookgDt><Dt>2026-12-16</Dt></BookgDt><AcctSvcrRef>2026121600112</AcctSvcrRef>${content}</Ntry>`;
const camt = (...entries: ReadonlyArray<string>) =>
  `<?xml version="1.0" encoding="UTF-8"?>
  <Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><GrpHdr><MsgId>1</MsgId></GrpHdr><Stmt>
    <FrToDt><FrDtTm>2026-12-03T00:00:00+01:00</FrDtTm><ToDtTm>2026-12-23T23:59:59+01:00</ToDtTm></FrToDt>
    <Acct><Id><IBAN>DE02 1203 0000 0000 2020 51</IBAN></Id><Ccy>EUR</Ccy><Nm>Business account</Nm></Acct>
    ${Array.join(entries, "\n")}
  </Stmt></BkToCstmrStmt></Document>`;
const paid = (name: string, text: string, more = "") =>
  `<TxDtls><Refs><EndToEndId>NOTPROVIDED</EndToEndId></Refs>${more}<RltdPties><Dbtr><Nm>${name}</Nm></Dbtr>
    <DbtrAcct><Id><IBAN>DE89370400440532013000</IBAN></Id></DbtrAcct></RltdPties>
    <RmtInf><Ustrd>${text}</Ustrd></RmtInf></TxDtls>`;

const part = (amount: string, name: string) =>
  paid(name, "RE 1", `<AmtDtls><TxAmt><Amt Ccy="EUR">${amount}</Amt></TxAmt></AmtDtls>`);

describe("A statement in XML", () => {
  it.effect("says of which account and which days it is, and of each payment who made it for what", () =>
    Effect.gen(function* () {
      const found = yield* only(camt(entry(`<NtryDtls>${paid("KANZLEI AYDIN", "RE 2036\n  2037")}</NtryDtls>`)));
      assert.strictEqual(found.format, "CAMT.053");
      assert.strictEqual(found.number, "DE02120300000000202051");
      assert.strictEqual(found.name, "Business account");
      assert.deepStrictEqual([found.from, found.until], [day("2026-12-03"), day("2026-12-23")]);
      assert.deepStrictEqual(found.movements, [
        {
          reference: "2026121600112",
          bookedOn: CalendarDate.make("2026-12-16"),
          amount: Amount.make(2646),
          party: "KANZLEI AYDIN",
          partyAccount: "DE89370400440532013000",
          text: "RE 2036 2037",
        },
      ]);
    }),
  );

  it.effect("has money that went away as less than nothing, also if it is one that came and is taken back", () =>
    Effect.gen(function* () {
      const back = "<RvslInd>true</RvslInd>";
      const { movements } = yield* only(camt(entry("", "DBIT"), entry(back), entry(back, "DBIT")));
      assert.deepStrictEqual(Array.map(movements, Struct.get("amount")), [-2646, -2646, 2646]);
    }),
  );

  it.effect("takes apart what a bank has booked at once, if the parts are all of it", () =>
    Effect.gen(function* () {
      const both = camt(entry(`<NtryDtls>${part("20.00", "A")}${part("6.46", "B")}</NtryDtls>`));
      assert.deepStrictEqual(
        Array.map((yield* only(both)).movements, ({ amount, party }) => [party, amount] as const),
        [
          ["A", 2000],
          ["B", 646],
        ],
      );
      const less = camt(entry(`<NtryDtls>${part("20.00", "A")}${part("6.00", "B")}</NtryDtls>`));
      assert.deepStrictEqual(Array.map((yield* only(less)).movements, Struct.get("amount")), [2646]);
    }),
  );

  it.effect("is read with a prefix before its names, in its newer version, and without what is not booked yet", () =>
    Effect.gen(function* () {
      const { format, movements } = yield* only(
        `<n:Document xmlns:n="urn:iso:std:iso:20022:tech:xsd:camt.052.001.08"><n:BkToCstmrAcctRpt><n:Rpt>
          <n:Acct><n:Id><n:Othr><n:Id>117-1</n:Id></n:Othr></n:Id></n:Acct>
          <n:Ntry><n:Amt Ccy="JPY">1200.00</n:Amt><n:CdtDbtInd>CRDT</n:CdtDbtInd><n:Sts><n:Cd>BOOK</n:Cd></n:Sts>
            <n:ValDt><n:DtTm>2026-12-16T09:00:00Z</n:DtTm></n:ValDt><n:NtryDtls><n:TxDtls><n:RltdPties><n:Dbtr>
            <n:Pty><n:Nm>山田花子</n:Nm></n:Pty></n:Dbtr></n:RltdPties></n:TxDtls></n:NtryDtls></n:Ntry>
          <n:Ntry><n:Amt Ccy="JPY">5</n:Amt><n:CdtDbtInd>CRDT</n:CdtDbtInd><n:Sts><n:Cd>PDNG</n:Cd></n:Sts></n:Ntry>
        </n:Rpt></n:BkToCstmrAcctRpt></n:Document>`,
      );
      assert.strictEqual(format, "CAMT.052");
      assert.deepStrictEqual(
        Array.map(movements, ({ amount, party }) => [party, amount] as const),
        [["山田花子", 1200]],
      );
    }),
  );

  it.effect("counts what nobody can read", () =>
    Effect.gen(function* () {
      const { movements, unreadable } = yield* only(
        camt(entry(""), "<Ntry><Amt Ccy='EUR'>1.005</Amt><BookgDt><Dt>2026-12-16</Dt></BookgDt></Ntry>"),
      );
      assert.strictEqual(movements.length, 1);
      assert.strictEqual(unreadable, 1);
    }),
  );
});

const german = `:20:STARTUMSE
:25:12030000/0000202051
:28C:00001/001
:60F:C261203EUR100,00
:61:2612161216CR26,46NTRFNONREF//2026121600112
:86:166?00SEPA-GUTSCHRIFT?109310?20EREF+NOTPROVIDED?21SVWZ+Rechnung 203
?226 und 2037, oder?30COBADEFFXXX?31DE89370400440532013000?32KANZLEI A
YDIN?33 UND PARTNER
:61:2701021231D4,9NMSCNONREF
:86:805?00ENTGELT?20Kontoführung
:62F:C270102EUR121,56
-`;

describe("A statement of SWIFT", () => {
  it.effect("says it in numbered parts, as German banks write them", () =>
    Effect.gen(function* () {
      const { currency, format, from, movements, number, until } = yield* only(german);
      assert.strictEqual(format, "MT940");
      assert.strictEqual(number, "12030000/0000202051");
      assert.strictEqual(currency, "EUR");
      assert.deepStrictEqual([from, until], [day("2026-12-03"), day("2027-01-02")]);
      assert.deepStrictEqual(movements, [
        {
          reference: "2026121600112",
          bookedOn: CalendarDate.make("2026-12-16"),
          amount: Amount.make(2646),
          party: "KANZLEI AYDIN UND PARTNER",
          partyAccount: "DE89370400440532013000",
          text: "Rechnung 2036 und 2037, oder",
        },
        {
          // The bank has booked it in the old year, and it counts from the new one.
          reference: "",
          bookedOn: CalendarDate.make("2026-12-31"),
          amount: Amount.make(-490),
          party: "",
          partyAccount: "",
          text: "Kontoführung",
        },
      ]);
    }),
  );

  it.effect("says it in names between slashes, as others write them, or only as text", () =>
    Effect.gen(function* () {
      const { movements } = yield* only(`{1:F01INGBNL2ABXXX0000000000}{2:I940INGBNL2AXXXN}{4:
:20:P261216000000001
:25:NL69INGB0123456789EUR
:60F:C261216EUR0,00
:61:261216C15,00NTRFEREF//01026121600001
:86:/TRTP/SEPA OVERBOEKING/IBAN/NL91ABNA0417164300/BIC/ABNANL2A/NAME/J
. JANSEN/REMI/USTD//INV-2041/EREF/NOTPROVIDED
:61:261216C1,00NTRFNONREF//01026121600002
:86:/CNTP/NL91ABNA0417164300/ABNANL2A/J. JANSEN///REMI/USTD//Again/
:61:261216C2,00NTRFNONREF
:86:PAYMENT FROM SOMEBODY
FOR 2042
:62F:C261216EUR18,00
-}`);
      assert.deepStrictEqual(
        Array.map(movements, ({ party, partyAccount, text }) => [party, partyAccount, text] as const),
        [
          ["J. JANSEN", "NL91ABNA0417164300", "INV-2041"],
          ["J. JANSEN", "NL91ABNA0417164300", "Again/"],
          ["", "", "PAYMENT FROM SOMEBODY FOR 2042"],
        ],
      );
    }),
  );

  it.effect(
    "is one for all days of an account, though the bank writes one for each, and is read as older programs write",
    () =>
      Effect.gen(function* () {
        const next = pipe(german, String.replaceAll("261216", "261217"), String.replaceAll("1216CR", "1217CR"));
        const bytes = Buffer.from(`${german}\r\n${next}`, "latin1");
        const file = yield* read(bytes, "DE");
        const statements = file._tag === "Statements" ? file.statements : [];
        assert.deepStrictEqual(
          Array.map(statements, ({ movements }) => movements.length),
          [4],
        );
        assert.strictEqual(statements[0]?.movements[1]?.text, "Kontoführung");
      }),
  );
});

it.effect(
  "A statement of a whole busy year is read while somebody waits",
  () =>
    Effect.gen(function* () {
      const movement = ":61:2601020102C12,50NTRFNONREF\n:86:166?00SEPA?20SVWZ+RE 2036?32KANZLEI AYDIN\n";
      const year = `:20:1\n:25:DE02120300000000202051\n:60F:C260101EUR0,00\n${String.repeat(60_000)(movement)}`;
      // Nor does an amount that no bank writes hold anything up.
      const endless = `:61:2601020102C1,${String.repeat(200_000)("0")}1NTRFNONREF\n`;
      const { movements, unreadable } = yield* only(`${year}${endless}`);
      assert.deepStrictEqual([movements.length, unreadable], [60_000, 1]);
    }),
  // What takes longer with every line would take minutes, and the program answers nobody meanwhile.
  { timeout: 20_000 },
);

it.effect("What no bank has written is refused", () =>
  Effect.gen(function* () {
    for (const text of ["", "Date;Amount", "<html><body/></html>", "<Document><A><B/></A>", ":20:X\n:25:1\n:86:x"]) {
      const { rule } = yield* Effect.flip(readText(text));
      assert.strictEqual(rule, "statement_unreadable");
    }
  }),
);
