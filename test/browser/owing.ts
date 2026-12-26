/** A customer who has something to pay. */
import { DateTime, Effect } from "effect";

import { given, open, signIn } from "#demo/Browser";
import { staffEmail } from "#demo/Sample";
import { NewCustomer } from "#domain/Accounts";
import * as CalendarDate from "#domain/CalendarDate";
import { InvoiceInput } from "#domain/Invoices";

import { Installation } from "./installation.ts";

/** Makes one with an unpaid invoice for each amount. What staff ask of the server comes along, to see what became of it. */
export const owing = Effect.fn("owing")(function* (
  { email, name }: { readonly email: string; readonly name: string },
  amounts: ReadonlyArray<number>,
) {
  const { url } = yield* Installation;
  const { staff } = yield* open(url).pipe(Effect.tap((api) => signIn(api, "staff", staffEmail)));
  const today = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  const id = yield* staff.customers.add({
    payload: yield* given(NewCustomer, {
      name,
      company: "",
      address: null,
      phone: null,
      taxId: "",
      timeZone: null,
      marketing: "none",
      email,
      language: "de",
      currency: "EUR",
    }),
  });
  const invoices = yield* Effect.forEach(
    amounts,
    Effect.fnUntraced(function* (amount) {
      const invoiceId = yield* staff.staffBilling.addInvoice({
        params: { id },
        payload: yield* given(InvoiceInput, {
          due: today,
          notes: "",
          lines: [{ description: "Beratung", amount, taxable: false }],
        }),
      });
      yield* staff.staffBilling.issueInvoice({ params: { id: invoiceId }, payload: { announce: false } });
      return yield* staff.staffBilling.invoice({ params: { id: invoiceId } });
    }),
  );
  return { id, invoices, staff, today };
});
