/**
 * An order of transfers in euros, in the form of ISO 20022 that European banks take from their customers.
 *
 * @see https://www.iso20022.org/iso-20022-message-definitions?search=pain.001.001.09
 */
import { Array, DateTime } from "effect";

import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import type { Money } from "#domain/Money";
import type { PayoutAccount } from "#domain/Payouts";

import { type Child, element, write } from "./Xml.ts";

/** What is sent, and where to. */
export interface Transfer {
  readonly account: PayoutAccount;
  readonly amount: Money;
}

const node = (name: string, ...children: ReadonlyArray<Child>) => element(name, {}, ...children);

/** The bank of an account. The one of whoever pays has to be written, even if only to say that it is not known. */
const bankOf = (name: string, bic: string, isRequired: boolean) =>
  bic === ""
    ? isRequired
      ? node(name, node("FinInstnId", node("Othr", node("Id", "NOTPROVIDED"))))
      : null
    : node(name, node("FinInstnId", node("BICFI", bic)));

const accountOf = (name: string, iban: string) => node(name, node("Id", node("IBAN", iban)));

/** As much as a bank takes of a name and of what a transfer says. */
const short = (text: string, length: number) => Array.join(Array.take(Array.fromIterable(text), length), "");

const longestName = 70;
const longestRemittance = 140;

/** What all of the transfers have in common. */
interface Order {
  /** What the bank knows the file by, so that it takes each only once. */
  readonly id: string;
  readonly at: DateTime.Utc;
  readonly name: string;
  readonly iban: string;
  readonly bic: string;
  readonly on: CalendarDate;
  readonly reference: string;
}

const written = ({ amount, currency }: Money) => Amount.format(amount, currency.decimals);

/** The file for the bank. */
export const order = (
  { at, bic, iban, id, name, on, reference }: Order,
  transfers: ReadonlyArray<Transfer>,
): string => {
  const [count, sum] = [
    node("NbOfTxs", `${transfers.length}`),
    node(
      "CtrlSum",
      Array.match(transfers, {
        onEmpty: () => "0",
        onNonEmpty: (those) =>
          Amount.format(
            Amount.sumAll(Array.map(those, ({ amount }) => amount.amount)),
            those[0].amount.currency.decimals,
          ),
      }),
    ),
  ];
  return write(
    element(
      "Document",
      { xmlns: "urn:iso:std:iso:20022:tech:xsd:pain.001.001.09" },
      node(
        "CstmrCdtTrfInitn",
        node(
          "GrpHdr",
          node("MsgId", id),
          node("CreDtTm", DateTime.formatIso(at)),
          count,
          sum,
          node("InitgPty", node("Nm", short(name, longestName))),
        ),
        node(
          "PmtInf",
          node("PmtInfId", id),
          node("PmtMtd", "TRF"),
          count,
          sum,
          node("PmtTpInf", node("SvcLvl", node("Cd", "SEPA"))),
          node("ReqdExctnDt", node("Dt", on)),
          node("Dbtr", node("Nm", short(name, longestName))),
          accountOf("DbtrAcct", iban),
          bankOf("DbtrAgt", bic, true),
          node("ChrgBr", "SLEV"),
          ...Array.map(transfers, ({ account, amount }, index) =>
            node(
              "CdtTrfTxInf",
              node("PmtId", node("EndToEndId", `${id}-${index + 1}`)),
              node("Amt", element("InstdAmt", { Ccy: "EUR" }, written(amount))),
              bankOf("CdtrAgt", account.bic, false),
              node("Cdtr", node("Nm", short(account.holder, longestName))),
              accountOf("CdtrAcct", account.number),
              node("RmtInf", node("Ustrd", short(reference, longestRemittance))),
            ),
          ),
        ),
      ),
    ),
  );
};
