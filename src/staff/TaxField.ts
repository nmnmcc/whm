/** Whether something is taxed, with the taxes that whoever pays for it has to pay. */
import { Array } from "effect";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { Policy } from "#domain/Tax";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const TaxField = <M, Whole extends object>(
  fields: Fields.Fields<M, Whole>,
  { format }: Wording,
  { support: { fee: own } }: StaffTexts,
  { path, set, value }: Form.Cell<boolean, Whole>,
  { inclusive, tax1, tax2 }: Policy,
  /** What it was before somebody changed it, in the words of the two. */
  hint?: (words: { readonly taxed: string; readonly untaxed: string }) => string | undefined,
) => {
  const rates = Array.filter([tax1.rate, tax2.rate], (rate) => rate > 0);
  const all = format.list(Array.map(rates, format.rate));
  const taxed = Array.isReadonlyArrayEmpty(rates) ? own.taxFree : inclusive ? own.taxIncluded(all) : own.taxAdded(all);
  return fields.select<"taxed" | "untaxed">(
    { path, value: value ? "taxed" : "untaxed", set: (tax) => set(tax === "taxed") },
    {
      label: own.tax,
      hint: hint?.({ taxed, untaxed: own.untaxed }),
      options: [
        { value: "taxed", label: taxed },
        { value: "untaxed", label: own.untaxed },
      ],
    },
  );
};
