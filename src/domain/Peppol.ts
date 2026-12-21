/**
 * Peppol, the network over which access points hand electronic invoices to each other. Whoever takes part is found under
 * a scheme and a value in it, such as `0204` and a Leitweg-ID.
 *
 * @see https://docs.peppol.eu/poacc/billing/3.0/codelist/eas/
 */
import { Schema, String, Struct } from "effect";

import { DeliveryId } from "./Ids.ts";
import { LeitwegId } from "./LeitwegId.ts";
import { expects, fitting } from "./Problem.ts";
import { OptionalCode } from "./Text.ts";
import { DocumentKind } from "./Vocabulary.ts";

/**
 * The schemes of electronic addresses that Peppol BIS Billing 3.0 accepts, by their code in ISO 6523 or in the list of
 * the European Commission, and the short names under which Peppol lists them.
 */
export const schemes = {
  "0002": "FR:SIRENE",
  "0007": "SE:ORGNR",
  "0009": "FR:SIRET",
  "0060": "DUNS",
  "0088": "GLN",
  "0096": "DK:P",
  "0097": "IT:FTI",
  "0106": "NL:KVK",
  "0130": "EU:NAL",
  "0135": "IT:SIA",
  "0142": "IT:SECETI",
  "0151": "AU:ABN",
  "0158": "SK:ICO",
  "0183": "CH:UIDB",
  "0184": "DK:DIGST",
  "0188": "JP:SST",
  "0190": "NL:OINO",
  "0191": "EE:CC",
  "0192": "NO:ORG",
  "0195": "SG:UEN",
  "0196": "IS:KTNR",
  "0198": "DK:ERST",
  "0199": "LEI",
  "0200": "LT:LEC",
  "0201": "IT:CUUO",
  "0204": "DE:LWID",
  "0208": "BE:EN",
  "0209": "GS1",
  "0210": "IT:CFI",
  "0211": "IT:IVA",
  "0216": "FI:OVT2",
  "0218": "LV:URN",
  "0221": "JP:IIN",
  "0225": "FR:CTC",
  "0230": "MY:EIF",
  "0235": "AE:TIN",
  "0240": "LU:MAT",
  "0242": "SPIS",
  "0244": "NG:TID",
  "0245": "SK:DIC",
  "0246": "DE:GEBA",
  "0248": "OM:VAT",
  "9910": "HU:VAT",
  "9913": "EU:REID",
  "9914": "AT:VAT",
  "9915": "AT:GOV",
  "9918": "IBAN",
  "9919": "AT:KUR",
  "9920": "ES:VAT",
  "9922": "AD:VAT",
  "9923": "AL:VAT",
  "9924": "BA:VAT",
  "9925": "BE:VAT",
  "9926": "BG:VAT",
  "9927": "CH:VAT",
  "9928": "CY:VAT",
  "9929": "CZ:VAT",
  "9930": "DE:VAT",
  "9931": "EE:VAT",
  "9932": "GB:VAT",
  "9933": "GR:VAT",
  "9934": "HR:VAT",
  "9935": "IE:VAT",
  "9936": "LI:VAT",
  "9937": "LT:VAT",
  "9938": "LU:VAT",
  "9939": "LV:VAT",
  "9940": "MC:VAT",
  "9941": "ME:VAT",
  "9942": "MK:VAT",
  "9943": "MT:VAT",
  "9944": "NL:VAT",
  "9945": "PL:VAT",
  "9946": "PT:VAT",
  "9947": "RO:VAT",
  "9948": "RS:VAT",
  "9949": "SI:VAT",
  "9950": "SK:VAT",
  "9951": "SM:VAT",
  "9952": "TR:VAT",
  "9953": "VA:VAT",
  "9957": "FR:VAT",
  "9959": "US:EIN",
} as const;

export const Scheme = Schema.Literals(Struct.keys(schemes));
export type Scheme = typeof Scheme.Type;

/** The value of a participant within its scheme. A Leitweg-ID has check digits, which are checked. */
const isRightIn = ({ scheme, value }: { readonly scheme: Scheme; readonly value: string }): boolean =>
  scheme !== "0204" || Schema.is(LeitwegId)(String.toUpperCase(value));

/**
 * Whoever takes part in Peppol, as their access point registered them. Values are the same in either case, and are
 * kept as they were entered.
 */
export const ParticipantId = Schema.Struct({
  scheme: Scheme,
  value: OptionalCode.check(Schema.isNonEmpty(), Schema.isPattern(/^\S+$/u, expects("word"))),
}).check(fitting("value", "leitweg_id", isRightIn));
export type ParticipantId = typeof ParticipantId.Type;

/**
 * Where a document is on its way through Peppol: not yet taken by the access point of the operator, on its way, at the
 * access point of the receiver, or not delivered.
 */
export const DeliveryState = Schema.Literals(["waiting", "transit", "delivered", "failed"]);
export type DeliveryState = typeof DeliveryState.Type;

/** A change of the state of a delivery, and what the access point said about it, if anything. */
export const DeliveryStep = Schema.Struct({
  at: Schema.DateTimeUtc,
  state: DeliveryState,
  /** In the words of the access point. */
  detail: Schema.NullOr(Schema.String),
});
export type DeliveryStep = typeof DeliveryStep.Type;

/** How a document of an invoice went through Peppol, with every step, the newest first. */
export const DeliveryView = Schema.Struct({
  id: DeliveryId,
  kind: DocumentKind.pick(["invoice", "credit_note", "debit_note"]),
  number: Schema.String,
  state: DeliveryState,
  steps: Schema.Array(DeliveryStep),
});
export type DeliveryView = typeof DeliveryView.Type;
