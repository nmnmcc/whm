/**
 * Checks electronic invoices as those who receive them do: against the schemas of their syntax, and against the rules
 * of EN 16931 and of the specifications that narrow it, in the XSLT that their publishers make of their Schematron.
 *
 * Beside this file, each under its licence:
 *
 * - `einvoice/ubl`: the schemas of UBL 2.1 by OASIS (https://docs.oasis-open.org/ubl/os-UBL-2.1/xsd/), with its notice
 *   in each file.
 * - `einvoice/cii`: the schemas of the Cross Industry Invoice D16B by UN/CEFACT, with its notice in each file, as CEN
 *   publishes them beside its rules.
 * - `einvoice/en16931`: the rules of EN 16931 for both syntaxes, release 1.3.17 of CEN/TC 434, under the EUPL 1.2
 *   (https://github.com/ConnectingEurope/eInvoicing-EN16931).
 * - `einvoice/xrechnung`: the rules of XRechnung 3.0.2, release 2.6.0 of KoSIT, under the Apache License 2.0
 *   (https://github.com/itplr-kosit/xrechnung-schematron).
 * - `einvoice/facturx`: the schema and the rules of Factur-X 1.10, which is ZUGFeRD 2.6, in the profile EN 16931. FeRD
 *   puts these artefacts under the Apache License 2.0 (https://www.ferd-net.de, “Disclaimer and rights of use”).
 *
 * The rules of Peppol BIS Billing 3.0 come without such a licence, so `einvoice/peppol.sh` fetches them.
 */
import { Array, Effect, FileSystem, Result, String } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { Format, Source, Syntax } from "#domain/Electronic";
import { LeitwegId } from "#domain/LeitwegId";
import * as Rate from "#domain/Rate";
import { CountryCode, CurrencyCode } from "#domain/Text";

const here = `${import.meta.dirname}/einvoice`;
const fetched = `${import.meta.dirname}/../../.devenv/peppol-3.1.0`;

type Check = { readonly _tag: "Schema"; readonly file: string } | { readonly _tag: "Rules"; readonly file: string };

const schema = (file: string): Check => ({ _tag: "Schema", file: `${here}/${file}` });
const rules = (file: string): Check => ({ _tag: "Rules", file });

/** What a file has to pass, by its syntax, its root and the specification that it follows. */
const checksOf = (syntax: Syntax, format: Format, isCreditNote: boolean): ReadonlyArray<Check> =>
  syntax === "ubl"
    ? [
        schema(isCreditNote ? "ubl/maindoc/UBL-CreditNote-2.1.xsd" : "ubl/maindoc/UBL-Invoice-2.1.xsd"),
        rules(`${here}/en16931/EN16931-UBL-validation.xslt`),
        ...(format === "xrechnung" ? [rules(`${here}/xrechnung/XRechnung-UBL-validation.xsl`)] : []),
        ...(format === "peppol" ? [rules(`${fetched}/PEPPOL-EN16931-UBL.xsl`)] : []),
      ]
    : [
        schema("cii/CrossIndustryInvoice_100pD16B.xsd"),
        rules(`${here}/en16931/EN16931-CII-validation.xslt`),
        ...(format === "xrechnung" ? [rules(`${here}/xrechnung/XRechnung-CII-validation.xsl`)] : []),
        ...(format === "peppol" ? [rules(`${fetched}/PEPPOL-EN16931-CII.xsl`)] : []),
        ...(format === "facturx"
          ? [schema("facturx/Factur-X_1.10.0_EN16931.xsd"), rules(`${here}/facturx/FACTUR-X_EN16931.xslt`)]
          : []),
      ];

const attribute = (name: string, tag: string): string => new RegExp(`\\b${name}="([^"]*)"`, "u").exec(tag)?.[1] ?? "";

/** The rules that a report in SVRL says are broken. Warnings and hints are not. */
const brokenIn = (report: string): ReadonlyArray<string> =>
  Array.filterMap(
    Array.fromIterable(
      String.matchAll(/<svrl:(failed-assert|successful-report)\b([^>]*)>([\s\S]*?)<\/svrl:\1>/gu)(report),
    ),
    ([, , tag = "", inner = ""]) => {
      const flag = attribute("flag", tag);
      const text = String.trim(/<svrl:text>([\s\S]*?)<\/svrl:text>/u.exec(inner)?.[1] ?? "");
      return flag === "warning" || flag === "information"
        ? Result.failVoid
        : Result.succeed(`${attribute("id", tag)} ${text}`);
    },
  );

/** Every rule that a document breaks, and every way in which it misses its schema. None, if it is right. */
export const problems = Effect.fn("problems")(function* (
  xml: string,
  { format, syntax, type }: { readonly format: Format; readonly syntax: Syntax; readonly type: string },
) {
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  if (format === "peppol") {
    const fetching = ChildProcess.make("bash", [`${here}/peppol.sh`, fetched]);
    const code = yield* spawner.exitCode(fetching);
    if (code !== 0) return yield* Effect.die(`peppol.sh ended with ${code}`);
  }
  const file = yield* fs.makeTempFileScoped({ suffix: ".xml" });
  yield* fs.writeFileString(file, xml);
  const found = yield* Effect.forEach(checksOf(syntax, format, syntax === "ubl" && type === "381"), (check) =>
    check._tag === "Schema"
      ? Effect.gen(function* () {
          const command = ChildProcess.make("xmllint", ["--noout", "--schema", check.file, file]);
          const output = yield* spawner.string(command, { includeStderr: true });
          return Array.filter(
            String.split("\n")(output),
            (line) => line !== "" && !String.endsWith(" validates")(line),
          );
        })
      : Effect.map(spawner.string(ChildProcess.make("saxon-he", [`-s:${file}`, `-xsl:${check.file}`])), brokenIn),
  );
  return Array.flatten(found);
});

const on = (day: string) => CalendarDate.make(day);
const money = (amount: number) => Amount.Amount.make(amount);

/** A place in Germany, or elsewhere. */
export const placeIn = (country: string) => ({
  lines: ["Hauptstraße 1"],
  city: "Berlin",
  postcode: "10115",
  subdivision: "",
  country: CountryCode.make(country),
});

/** A policy of one tax, at a rate in percent. */
export const taxedAt = (
  percent: number,
  others: { readonly inclusive?: boolean; readonly reverseCharge?: boolean } = {},
) => ({
  tax1: { name: {}, rate: Rate.Rate.make(percent * 1000) },
  tax2: { name: {}, rate: Rate.zero },
  compound: false,
  inclusive: others.inclusive ?? false,
  perLine: false,
  reverseCharge: others.reverseCharge ?? false,
});

/**
 * A German operator who bills a public buyer in Germany for hosting with tax, a domain without, and a discount: 10.00,
 * 12.00 and -1.00, of which 9.00 are taxed at 19 %.
 */
export const sample = (format: Format, kind: Source["kind"]): Source => ({
  format,
  kind,
  number: { invoice: "RE-2026-0001", credit_note: "GS-2026-0001", debit_note: "NB-2026-0001" }[kind],
  issuedOn: on("2026-12-21"),
  dueOn: kind === "credit_note" ? null : on("2027-01-04"),
  currency: { code: CurrencyCode.make("EUR"), decimals: 2 },
  note: kind === "invoice" ? "" : "Because <it> & more\nAbteilung: IT",
  preceding: kind === "invoice" ? null : { number: "RE-2026-0001", issuedOn: on("2026-12-01") },
  seller: {
    name: "Hosting GmbH",
    taxId: "DE123456789",
    registration: "",
    address: placeIn("DE"),
    contact: { name: "Accounting", phone: "+49 30 1234567", email: "billing@example.com" },
    peppolId: { scheme: "9930", value: "DE123456789" },
  },
  buyer: {
    name: "Stadt Musterhausen",
    taxId: "",
    address: placeIn("DE"),
    email: "purchasing@example.org",
    peppolId: format === "peppol" ? { scheme: "0204", value: "04011000-1234512345-06" } : null,
    leitwegId: LeitwegId.make("04011000-1234512345-06"),
    reference: "",
  },
  payment: { gateway: "banktransfer", account: "DE02120300000000202051", bic: "BYLADEM1001" },
  policy: taxedAt(19),
  taxName: "",
  untaxed: { category: "E", reason: "Exempt under § 4 UStG" },
  lines: [
    {
      description: "Hosting L",
      amount: money(1000),
      taxable: true,
      attributes: [
        { name: "Kostenstelle", value: "4711 <A> & B" },
        { name: "System", value: "Debian\nohne Panel" },
      ],
      period: { start: on("2026-12-01"), end: on("2027-01-01") },
    },
    { description: "example.de", amount: money(1200), taxable: false, attributes: [], period: null },
    { description: "Discount", amount: money(-100), taxable: true, attributes: [], period: null },
  ],
  totals: { subtotal: money(2100), tax1: money(171), tax2: money(0), total: money(2271) },
  paid: money(0),
});
