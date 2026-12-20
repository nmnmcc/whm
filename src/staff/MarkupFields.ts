/** How much is added to what registrars ask for: a choice between a percentage and an amount, and the one or the other. */
import { Match } from "effect";

import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import type { Markup } from "#domain/Costs";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Values = typeof Markup.Encoded;

export const blankMarkup: Values = { _tag: "Share", rate: noNumber };
const blank: Readonly<Record<Values["_tag"], Values>> = {
  Share: blankMarkup,
  Fixed: { _tag: "Fixed", amount: noNumber },
};

export const MarkupFields = <M, Whole extends object>(
  fields: Fields<M, Whole>,
  { catalog: { extensions } }: StaffTexts,
  cell: Form.Cell<Values, Whole>,
  currency: Currency,
  label = extensions.costs.markup,
) => {
  const { costs } = extensions;
  return [
    fields.select(
      { path: `${cell.path}._tag`, value: cell.value._tag, set: (kind) => cell.set(blank[kind]) },
      {
        label,
        options: [
          { value: "Share", label: costs.share },
          { value: "Fixed", label: costs.fixed },
        ],
      },
    ),
    Match.valueTags(cell.value, {
      Share: (share) => fields.rate(Form.at({ ...cell, value: share }, "rate"), { label: costs.rate }),
      Fixed: (fixed) => fields.amount(Form.at({ ...cell, value: fixed }, "amount"), currency, { label: costs.amount }),
    }),
  ] as const;
};
