/** How customers pay who send the money themselves: where it goes, under which name, and as a code for the app of a bank. */
import { Array, Option, Schema, String } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { isIban } from "./Electronic.ts";
import { PayableId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { WayToPay } from "./Payments.ts";
import { InvoiceName } from "./Reference.ts";
import { inFours } from "./Text.ts";
import { TranslatedNotes } from "./Translated.ts";

/** The account of a bank that the money is sent to. */
export const Payee = Schema.Struct({
  holder: Schema.String,
  /** An IBAN, or what the country has instead. */
  number: Schema.String,
  /** The name of the bank, or empty. */
  bank: Schema.String,
  /** What SWIFT calls the bank, or empty. */
  bic: Schema.String,
});
export type Payee = typeof Payee.Type;

/** What the customer does by themselves to pay an invoice, or several at once. */
export const BankTransfer = Schema.Struct({
  id: PayableId,
  way: WayToPay,
  /** Nothing if the money goes to no bank, such as cash at a counter. */
  payee: Schema.NullOr(Payee),
  /** What else the operator says of it. */
  text: TranslatedNotes,
  amount: Money,
  /** The same in the currency of the customer, which is another one if the operator takes another. */
  owed: Money,
  /** What the customer writes on the transfer, by which it is told from others: the numbers of the invoices. */
  reference: Schema.String,
  invoices: Schema.Array(Schema.Struct({ ...InvoiceName.fields, dueOn: CalendarDate, balance: Money })),
  /** Whether the customer has announced it. */
  isAnnounced: Schema.Boolean,
  /** The last day on which the money is waited for once it is announced, or nothing if it cannot be. */
  waitsUntil: Schema.NullOr(CalendarDate),
});
export type BankTransfer = typeof BankTransfer.Type;

/** Without spaces, and in capitals. */
const compact = (text: string): string => String.toUpperCase(String.replace(/\s+/gu, "")(text));

/** Whether a number begins as an IBAN does, and its check digits say that it is none. */
export const isWrongIban = (number: string): boolean =>
  /^[A-Z]{2}\d{2}/u.test(compact(number)) && !isIban(compact(number));

export const hasIban = ({ number }: Pick<Payee, "number">): boolean => isIban(compact(number));

/** An IBAN in groups of four, as people read it. Any other number stays as it was written. */
export const grouped = (number: string): string => (hasIban({ number }) ? inFours(compact(number)) : number);

/** The number of an account as a bank takes it from the clipboard. */
export const copied = (number: string): string => (hasIban({ number }) ? compact(number) : number);

/** As much as the code has room for. */
const longestHolder = 70;
const longestReference = 140;

/**
 * The code that the apps of banks in Europe read a transfer from (EPC069-12), for euros that go to an IBAN.
 *
 * **Example** (A transfer in euros, and one that no code is for)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Option } from "effect";
 *
 * import { Amount } from "#domain/Amount";
 * import { codeOf } from "#domain/BankTransfers";
 * import { CurrencyCode } from "#domain/Text";
 *
 * const payee = { holder: "Aoi Hosting", number: "DE02 1203 0000 0000 2020 51", bank: "", bic: "" };
 * const sent = (code: string) => ({ amount: Amount.make(1250), currency: { code: CurrencyCode.make(code), decimals: 2 } });
 *
 * deepStrictEqual(
 *   codeOf({ payee, amount: sent("EUR"), reference: "INV-7" }),
 *   Option.some("BCD\n002\n1\nSCT\n\nAoi Hosting\nDE02120300000000202051\nEUR12.50\n\n\nINV-7"),
 * );
 * deepStrictEqual(codeOf({ payee, amount: sent("USD"), reference: "INV-7" }), Option.none());
 * ```
 */
export const codeOf = ({
  amount: { amount, currency },
  payee,
  reference,
}: Pick<BankTransfer, "amount" | "payee" | "reference">): Option.Option<string> => {
  if (payee === null || currency.code !== "EUR" || amount <= 0 || !hasIban(payee)) return Option.none();
  return Option.some(
    Array.join(
      [
        "BCD",
        "002",
        // UTF-8
        "1",
        "SCT",
        compact(payee.bic),
        String.slice(0, longestHolder)(payee.holder),
        compact(payee.number),
        `EUR${(amount / 10 ** currency.decimals).toFixed(2)}`,
        // Neither a purpose, nor a reference with check digits.
        "",
        "",
        String.slice(0, longestReference)(reference),
      ],
      "\n",
    ),
  );
};
