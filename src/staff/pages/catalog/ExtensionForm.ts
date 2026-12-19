/** The form for a domain extension, whether it is new or there already. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import type { CurrencyView } from "#domain/Currencies";
import { ExtensionEdit, ExtensionInput } from "#domain/Extensions";
import { registrars } from "#domain/Modules";
import { Extension } from "#domain/Text";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { ExtensionPriceFields } from "./PriceFields.ts";

export class AddExtension extends UiHttpApi.CommandService<AddExtension>()("staff/AddExtension", {
  ...commands,
  group: "catalog",
  endpoint: "addExtension",
}) {}
export class EditExtension extends UiHttpApi.CommandService<EditExtension>()("staff/EditExtension", {
  ...commands,
  group: "catalog",
  endpoint: "editExtension",
}) {}

export const AddForm = Form.make("AddForm", {
  input: ExtensionInput,
  command: AddExtension,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", Extension, {
  input: ExtensionEdit,
  command: EditExtension,
  args: (payload, extension) => ({ params: { extension }, payload }),
});
export const filled = Form.filled(ExtensionEdit);

type Values = typeof ExtensionEdit.Encoded;

export const blank = (registrar: Values["registrar"]): typeof ExtensionInput.Encoded => ({
  extension: "",
  registrar,
  authCodeRequired: true,
  idProtection: false,
  graceDays: 30,
  prices: [],
});

/** The fields that a new extension and one that is there already have in common. */
export const ExtensionInputs = <M, Whole extends Values>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Whole>,
  fields: Fields.Fields<M, Whole>,
  { currencies, others }: { readonly currencies: ReadonlyArray<CurrencyView>; readonly others: CatalogChoices },
) => {
  const own = texts.catalog.extensions;
  const { whole } = form;
  const { authCodeRequired, graceDays, idProtection, prices, registrar } = whole.value;
  const choices = registrar === null ? others.registrars : Array.union(others.registrars, [registrar]);
  return [
    h.div
      .key("registrar")
      .class("form")
      .children(
        Array.isReadonlyArrayNonEmpty(choices)
          ? fields.optionalSelect(
              { path: "registrar", value: registrar, set: (name) => ({ ...whole.value, registrar: name }) },
              {
                label: own.registrar,
                hint: own.registrarHint,
                none: own.noRegistrar,
                options: Array.map(choices, (value) => ({ value, label: registrars[value].label })),
              },
            )
          : h.p.class("notice").children(own.noRegistrars),
      ),
    h.div
      .key("prices")
      .children(
        ExtensionPriceFields(
          h,
          words,
          texts,
          form,
          { path: "prices", value: prices, set: (next) => ({ ...whole.value, prices: next }) },
          currencies,
        ),
      ),
    h.div
      .key("rules")
      .class("form")
      .children(
        fields.integer(
          { path: "graceDays", value: graceDays, set: (days) => ({ ...whole.value, graceDays: days }) },
          { label: own.graceDays, unit: texts.catalog.products.days },
        ),
        fields.checkbox(
          {
            path: "authCodeRequired",
            value: authCodeRequired,
            set: (is) => ({ ...whole.value, authCodeRequired: is }),
          },
          { label: own.authCodeRequired, hint: own.authCodeHint },
        ),
        fields.checkbox(
          { path: "idProtection", value: idProtection, set: (is) => ({ ...whole.value, idProtection: is }) },
          { label: own.idProtection, hint: own.idProtectionHint },
        ),
      ),
    h.div.key("submit").children(fields.submit(words.messages.common.save)),
  ] as const;
};
