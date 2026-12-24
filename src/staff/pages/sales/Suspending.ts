/** What staff fill in to suspend services: why, until when, and whether they are billed meanwhile. */
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { StaffSuspension } from "#domain/Services";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Terms = typeof StaffSuspension.Encoded;

/** How staff usually suspend something. */
export const usualTerms: Terms = { note: "", remark: "", resumesOn: null, isBilled: true, isMailed: true };

export const SuspensionFields = <M, Whole extends object>(
  h: Html.H<M>,
  { billing, sales }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  terms: Form.Cell<Terms, Whole>,
  /** Whether there is a time to pay for that could stand still. */
  hasTime: boolean,
) => {
  const own = sales.service.suspension;
  const isBilled = Form.at(terms, "isBilled");
  return [
    fields.text(Form.at(terms, "note"), { label: own.reason }),
    fields.area(Form.at(terms, "remark"), { label: own.remark }),
    h.div.class("columns").children(
      fields.optionalDay(Form.at(terms, "resumesOn"), { label: own.resumesOn }),
      hasTime &&
        fields.select(
          {
            path: isBilled.path,
            value: isBilled.value ? "billed" : "paused",
            set: (next) => isBilled.set(next === "billed"),
          },
          {
            label: own.billing,
            options: [
              { value: "billed", label: own.billed },
              { value: "paused", label: own.paused },
            ],
          },
        ),
    ),
    fields.checkbox(Form.at(terms, "isMailed"), { label: billing.refunding.notify }),
  ] as const;
};
