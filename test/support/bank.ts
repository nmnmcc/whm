/** What a bank writes about the money that came to an account of the operator, or went from it. */
import { Array, Effect } from "effect";

import * as Amount from "#domain/Amount";
import type { StatementReading } from "#domain/BankEntries";
import * as BankEntries from "#server/BankEntries";
import type * as Ledger from "#server/Ledger";

import * as World from "./world.ts";

export interface Line {
  readonly name: string;
  readonly account?: string;
  /** As the bank writes it, with a minus if the money went away. */
  readonly amount: string;
  readonly text?: string;
  readonly on?: string;
  readonly reference?: string;
}

const entryOf = (currency: string) =>
  function ({ account = "", amount, name, on = "2025-01-14", reference = "", text = "" }: Line) {
    const [, minus, figures = ""] = /^(-?)(.*)$/.exec(amount) ?? [];
    return `<Ntry><Amt Ccy="${currency}">${figures}</Amt><CdtDbtInd>${minus === "-" ? "DBIT" : "CRDT"}</CdtDbtInd>
      <Sts>BOOK</Sts><BookgDt><Dt>${on}</Dt></BookgDt><AcctSvcrRef>${reference}</AcctSvcrRef><NtryDtls><TxDtls>
      <RltdPties><Dbtr><Nm>${name}</Nm></Dbtr><DbtrAcct><Id><IBAN>${account}</IBAN></Id></DbtrAcct></RltdPties>
      <RmtInf><Ustrd>${text}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`;
  };

export const statement = (lines: ReadonlyArray<Line>, currency = "USD") =>
  new TextEncoder().encode(`<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
    <Acct><Id><IBAN>DE02120300000000202051</IBAN></Id><Ccy>${currency}</Ccy><Nm>Business account</Nm></Acct>
    ${Array.join(Array.map(lines, entryOf(currency)), "\n")}</Stmt></BkToCstmrStmt></Document>`);

export const byHand: StatementReading = { gateway: "Bank", isAutomatic: false };

/** A bank tells of money that pays all of an invoice, and staff see whose it is. */
export const payByBank = Effect.fn("bank.payByBank")(function* (
  { customerId, id }: Pick<Ledger.Invoice, "customerId" | "id">,
  line: Omit<Line, "amount">,
) {
  const { payable } = yield* World.invoiceNow(id);
  yield* BankEntries.enter(statement([{ ...line, amount: Amount.format(Amount.Amount.make(payable), 2) }]), byHand);
  const { entries } = yield* BankEntries.list({ state: "open" });
  const [entry] = entries;
  if (entry === undefined) return yield* Effect.die("The bank told of nothing");
  return yield* World.onAccount(
    customerId,
    BankEntries.match({
      entries: [entry.id],
      invoices: [{ id, amount: Amount.Positive.make(payable) }],
      waives: false,
      remembers: true,
    }),
  );
});
