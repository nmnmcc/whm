/** The form for an add-on, whether it is new or there already. */
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { AddonInput } from "#domain/Addons";
import type { CurrencyView } from "#domain/Currencies";
import { AddonId } from "#domain/Ids";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { ProductChecks, type Shelves } from "./Parts.ts";
import { PriceFields } from "./PriceFields.ts";

export class AddAddon extends UiHttpApi.CommandService<AddAddon>()("staff/AddAddon", {
  ...commands,
  group: "catalog",
  endpoint: "addAddon",
}) {}
export class EditAddon extends UiHttpApi.CommandService<EditAddon>()("staff/EditAddon", {
  ...commands,
  group: "catalog",
  endpoint: "editAddon",
}) {}

export const AddForm = Form.make("AddForm", {
  input: AddonInput,
  command: AddAddon,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", AddonId, {
  input: AddonInput,
  command: EditAddon,
  args: (payload, id) => ({ params: { id }, payload }),
});
export const filled = Form.filled(AddonInput);

type Values = typeof AddonInput.Encoded;

export const blank: Values = { name: {}, description: {}, taxable: true, retired: false, products: [], prices: [] };

export const AddonInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  { currencies, ...shelves }: Shelves & { readonly currencies: ReadonlyArray<CurrencyView> },
) => {
  const fields = Fields.of(h, words, form);
  const { catalog: common } = texts;
  return form
    .root(h.form.class("stack stack-l"))
    .children(
      h.section
        .class("form")
        .children(
          fields.translated(fields.cell("name"), { label: common.name }),
          fields.translated(fields.cell("description"), { label: common.description, rows: 3 }),
        ),
      h.section
        .class("stack")
        .children(
          PriceFields(h, words, texts, form, fields.cell("prices"), currencies, common.addons.pricesHint),
          fields.checkbox(fields.cell("taxable"), { label: common.taxable, hint: common.taxableHint }),
        ),
      ProductChecks(h, words, fields, fields.cell("products"), shelves, { label: common.forProducts }),
      fields.checkbox(fields.cell("retired"), { label: common.retired, hint: common.retiredHint }),
      fields.submit(words.messages.common.save),
    );
};
