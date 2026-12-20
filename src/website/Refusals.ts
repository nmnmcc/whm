/** What PostgreSQL says to whoever changes the books behind the back of wsctl. A test asks it. */
export interface Refusal {
  readonly statement: string;
  readonly answer: string;
}

/** The first invoice is paid. */
export const refusals: ReadonlyArray<Refusal> = [
  {
    statement: "UPDATE invoices SET total = 1 WHERE number = 'INV-1';",
    answer: "what an invoice says cannot change once it is issued",
  },
  {
    statement: "DELETE FROM invoices WHERE number = 'INV-1';",
    answer: "an invoice that was issued stays in the books",
  },
  {
    statement: "DELETE FROM transactions;",
    answer: "transactions are only ever added",
  },
  {
    statement: "UPDATE customers SET credit = 1000000;",
    answer: "credit is the sum of the credit entries",
  },
];
