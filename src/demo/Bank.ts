/** The operator's bank, which writes who has sent money, and what staff do with that. */
import { Array, DateTime, Effect, Option, Schema } from "effect";

import * as Amount from "#domain/Amount";
import { StatementInput } from "#domain/BankEntries";
import * as CalendarDate from "#domain/CalendarDate";
import { besideFiles } from "#domain/Files";
import { escaped } from "#server/Markup";

import type { Browser } from "./Browser.ts";

export interface Transfer {
  readonly name: string;
  readonly account?: string;
  /** As the bank writes it, with a minus if the money went away. */
  readonly amount: string;
  readonly text?: string;
  readonly on: string;
  readonly reference?: string;
}

const entryOf = (currency: string) =>
  function ({ account = "", amount, name, on, reference = "", text = "" }: Transfer) {
    const [, minus, figures = ""] = /^(-?)(.*)$/.exec(amount) ?? [];
    return `<Ntry><Amt Ccy="${currency}">${figures}</Amt><CdtDbtInd>${minus === "-" ? "DBIT" : "CRDT"}</CdtDbtInd>
      <Sts>BOOK</Sts><BookgDt><Dt>${on}</Dt></BookgDt><AcctSvcrRef>${escaped(reference)}</AcctSvcrRef><NtryDtls><TxDtls>
      <RltdPties><Dbtr><Nm>${escaped(name)}</Nm></Dbtr><DbtrAcct><Id><IBAN>${account}</IBAN></Id></DbtrAcct></RltdPties>
      <RmtInf><Ustrd>${escaped(text)}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`;
  };

/** A statement as banks give it to programs, which is CAMT.053 of ISO 20022. */
export const statement = (transfers: ReadonlyArray<Transfer>, currency: string): string =>
  `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
    <Acct><Id><IBAN>DE02120300000000202051</IBAN></Id><Ccy>${currency}</Ccy><Nm>Business account</Nm></Acct>
    ${Array.join(Array.map(transfers, entryOf(currency)), "\n")}</Stmt></BkToCstmrStmt></Document>`;

/** Reads a statement in. What says itself which invoices it pays is booked at once. */
export const readIn = Effect.fn("Bank.readIn")(function* (
  { staff: { bank } }: Browser,
  transfers: ReadonlyArray<Transfer>,
  currency: string,
) {
  const payload = new FormData();
  const reading = { gateway: "banktransfer", isAutomatic: true, layout: null };
  payload.append("input", yield* Effect.orDie(Schema.encodeEffect(besideFiles(StatementInput))(reading)));
  payload.append("file", new File([statement(transfers, currency)], "statement.xml"));
  return yield* bank.enter({ payload });
});

/** Money for somebody to have a look at: a little too little for an invoice, some from nobody known, and some from no customer. */
export const puzzle = Effect.fn("Bank.puzzle")(function* (office: Browser) {
  const { bank, staffBilling } = office.staff;
  const on = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  const { entries: unpaid } = yield* staffBilling.invoices({ query: { status: "unpaid" } });
  const short = Array.findFirst(unpaid, ({ balance }) => balance.currency.code === "EUR" && balance.amount > 1000);
  yield* readIn(
    office,
    [
      { on, name: "Finanzamt für Körperschaften I", text: "Erstattung Umsatzsteuer", amount: "312.40" },
      { on, name: "WEBER PRAXIS", account: "AT611904300234573201", text: "Anzahlung Website", amount: "49.00" },
      ...Array.map(Option.toArray(short), ({ balance, customer, number }) => ({
        on,
        name: customer.name,
        text: `RE ${number ?? ""}`,
        // Another bank on the way has kept something.
        amount: Amount.format(Amount.subtract(balance.amount, Amount.Amount.make(54)), balance.currency.decimals),
      })),
      { on, name: "Stadtwerke", text: "Strom", amount: "-86.20" },
    ],
    "EUR",
  );
  const { entries } = yield* bank.entries({ query: { search: "Finanzamt" } });
  yield* Effect.forEach(entries, ({ id }) => bank.setAside({ payload: { entries: [id], isIgnored: true } }));
});
