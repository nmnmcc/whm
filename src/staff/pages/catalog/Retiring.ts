/** Ends the sale of a product, at once or on a later day, with what its address in the store leads to from then on. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { ProductId } from "#domain/Ids";
import { type ProductEntry, Retirement } from "#domain/Products";
import { isSold } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";

export class RetireProduct extends UiHttpApi.CommandService<RetireProduct>()("staff/RetireProduct", {
  ...commands,
  group: "catalog",
  endpoint: "retireProduct",
}) {}

export const RetireForm = Form.about("RetireForm", ProductId, {
  input: Retirement,
  command: RetireProduct,
  args: (payload, id) => ({ params: { id }, payload }),
  needs: "catalog.change",
  isFleeting: true,
});

export const RetireInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { catalog: { products: own } }: StaffTexts,
  form: Fields.Parts<typeof Retirement.Encoded>,
  /** The product among all of them, and where the page is without this form. */
  {
    back,
    entry,
    products,
  }: {
    readonly back: string;
    readonly entry: ProductEntry;
    readonly products: ReadonlyArray<ProductEntry>;
  },
) => {
  const fields = Fields.of(h, words, form);
  return fields.form(
    h.div.class("columns").children(
      fields.day(fields.cell("on"), { label: own.retiresOn }),
      // An add-on has no address that could lead anywhere.
      entry.place !== null &&
        fields.optionalSelect(fields.cell("replacementId"), {
          label: own.replacement,
          hint: own.replacementHint,
          options: Array.map(
            Array.filter(products, ({ id, place, status }) => id !== entry.id && place !== null && isSold(status)),
            ({ id, name }) => ({ value: id, label: words.translate(name) }),
          ),
        }),
    ),
    entry.services > 0 &&
      Effects(h, words, [{ icon: "renew", name: own.continuing, end: words.format.number(entry.services) }]),
    fields.finish(own.retire, back),
  );
};
