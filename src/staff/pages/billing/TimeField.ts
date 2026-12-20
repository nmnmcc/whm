/** What becomes of the time that somebody does not have to pay. */
import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { TimeLeft } from "#domain/Corrections";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const TimeField = <M, Whole extends object>(
  fields: Fields.Fields<M, Whole>,
  { billing: { invoice: own } }: StaffTexts,
  cell: Form.Cell<TimeLeft, Whole>,
  { hint, label }: { readonly label: string; readonly hint?: string },
) =>
  fields.select(
    { ...cell, value: cell.value ?? "rebilled" },
    {
      label,
      hint,
      options: [
        { value: "rebilled", label: own.rebilled },
        { value: "waived", label: own.waivedTime },
      ],
    },
  );
