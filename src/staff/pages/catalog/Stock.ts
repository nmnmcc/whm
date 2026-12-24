/** How many of a product are left. Every order takes one away, so that it holds at once and never waits. */
import { Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { ProductId } from "#domain/Ids";
import { Stock } from "#domain/Products";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";

export class SetProductStock extends UiHttpApi.CommandService<SetProductStock>()("staff/SetProductStock", {
  ...commands,
  group: "catalog",
  endpoint: "setProductStock",
}) {}

const Input = Schema.Struct({ stock: Schema.NullOr(Stock) });

export const StockForm = Form.about("StockForm", ProductId, {
  input: Input,
  command: SetProductStock,
  args: (payload, id) => ({ params: { id }, payload }),
});

export const StockInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { catalog: { products: own } }: StaffTexts,
  form: Fields.Parts<typeof Input.Encoded>,
) => {
  const fields = Fields.of(h, words, form);
  return fields.sheet(
    fields.group(
      "left",
      { label: own.stock },
      fields.optionalInteger(fields.cell("stock"), { label: own.left, hint: own.stockHint, none: own.unlimited }),
    ),
    fields.save("side"),
  );
};
