/** Transfers to the bank accounts of customers, as files for the bank of the operator and for spreadsheets. */
import { Array, DateTime, Effect, Stream } from "effect";

import { TransferColumn, type TransferFile } from "#domain/Affiliates";
import { isIban } from "#domain/Electronic";
import type { Cell } from "#domain/Reports";
import { companyAccount, companyCountry } from "#domain/Settings";

import * as Affiliates from "./Affiliates.ts";
import { encode } from "./Csv.ts";
import * as Sepa from "./documents/Sepa.ts";
import * as Ledger from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import { Office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import { type Reads, wordingFor } from "./Wording.ts";

/** What the transfers say: the reference, or who sends them. */
const saying = (reference: string, company: string) => (reference === "" ? company : reference);

/** The transfers to some affiliates as an order for the bank. */
export const sepa = Effect.fn("Transfers.sepa")(function* ({ affiliates, amounts, paidOn, reference }: TransferFile) {
  const { settings, today } = yield* Office;
  const own = companyAccount(settings);
  const transfers = yield* Affiliates.transfers({ affiliates, amounts });
  const areSepa = Array.every(
    transfers,
    ({ account, amount }) => amount.currency.code === "EUR" && isIban(account.number),
  );
  if (own === null || !isIban(own.id) || !areSepa) return yield* Ledger.refuse("transfers_not_sepa");
  const content = Sepa.order(
    {
      id: yield* Tokens.text(20, Tokens.lettersAndDigits),
      at: yield* DateTime.now,
      name: own.name,
      iban: own.id,
      bic: own.bic,
      on: paidOn,
      reference: saying(reference, settings.companyName),
    },
    transfers,
  );
  return {
    name: `transfers-${today}.xml`,
    type: "application/xml; charset=utf-8",
    content: Stream.encodeText(Stream.succeed(content)),
  };
});

/** The same as a table. */
export const table = Effect.fn("Transfers.table")(function* (
  { affiliates, amounts, paidOn, reference }: TransferFile,
  { language, timeZone }: Omit<Reads, "region">,
) {
  const { settings, today } = yield* Office;
  const wording = wordingFor({ language, timeZone, region: companyCountry(settings) }, settings);
  const cellsOf = ({ account, amount }: Sepa.Transfer): Readonly<Record<TransferColumn, Cell>> => ({
    holder: { _tag: "Text", value: account.holder },
    bankAccount: { _tag: "Text", value: account.number },
    bic: { _tag: "Text", value: account.bic },
    amount: { _tag: "Money", value: amount },
    currency: { _tag: "Text", value: amount.currency.code },
    day: { _tag: "Day", value: paidOn },
    reference: { _tag: "Text", value: saying(reference, settings.companyName) },
  });
  const rows = Array.map(yield* Affiliates.transfers({ affiliates, amounts }), cellsOf);
  return {
    name: `transfers-${today}.csv`,
    type: "text/csv; charset=utf-8",
    content: encode(
      Array.map(TransferColumn.literals, (column) => wording.messages.report.column[column]),
      Stream.fromIterable(Array.map(rows, (cells) => Array.map(TransferColumn.literals, (column) => cells[column]))),
      wording,
      yield* Modules.namedOpenly,
    ),
  };
});
