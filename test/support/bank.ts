/** What a bank writes about the money that came to an account of the operator, or went from it. */
import { Array, Effect } from "effect";

import * as Bank from "#demo/Bank";
import * as Amount from "#domain/Amount";
import type { StatementInput } from "#domain/BankEntries";
import * as BankEntries from "#server/BankEntries";
import type * as Ledger from "#server/Ledger";

import * as World from "./world.ts";

/** Without a day, it is the one before the company of the tests begins. */
export type Line = Omit<Bank.Transfer, "on"> & Partial<Pick<Bank.Transfer, "on">>;

export const statement = (lines: ReadonlyArray<Line>, currency = "USD") =>
  new TextEncoder().encode(
    Bank.statement(
      Array.map(lines, (line) => ({ on: "2025-01-14", ...line })),
      currency,
    ),
  );

export const byHand: StatementInput = { gateway: "Bank", isAutomatic: false, layout: null };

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
