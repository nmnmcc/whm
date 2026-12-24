/** What of a product waits, each part as it is and as it would be, to choose what customers see from now on. */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { told } from "#components/Toasts";
import { Words, type Wording } from "#components/Words";
import { ProductId } from "#domain/Ids";
import { ProductDraft, type ProductPart, ProductPublication, ProductView } from "#domain/Products";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { ValueLines } from "../../Values.ts";
import { partNames, saidOf } from "./Drafts.ts";
import { GetCatalogChoices, ListCurrencies, ListOptionGroups, ListProductGroups, ListProducts } from "./Parts.ts";
import { type Around, comparisonIn } from "./PartValues.ts";

class PublishProduct extends UiHttpApi.CommandService<PublishProduct>()("staff/PublishProduct", {
  ...commands,
  group: "catalog",
  endpoint: "publishProduct",
}) {}

const PublishForm = Form.about("PublishProductForm", ProductId, {
  input: ProductPublication,
  command: PublishProduct,
  args: (payload, id) => ({ params: { id }, payload }),
  needs: "catalog.change",
  isFleeting: true,
});

interface Waits {
  readonly product: ProductView;
  readonly draft: ProductDraft;
  readonly back: string;
}

const PublishInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<typeof ProductPublication.Encoded>,
  { back, draft: { changes, parts }, product }: Waits,
  around: Around,
) => {
  const fields = Fields.of(h, words, form);
  const { format } = words;
  const own = texts.catalog.products;
  const names = partNames(texts);
  const compare = comparisonIn(words, texts, around);
  const chosen = fields.cell("parts");
  const at = fields.cell("at");
  const chooses = (part: ProductPart) => ({
    path: `parts-${part}`,
    value: Array.contains(chosen.value, part),
    set: (isChosen: boolean) =>
      chosen.set(isChosen ? [...chosen.value, part] : Array.filter(chosen.value, (one) => one !== part)),
  });
  return fields.form(
    ...Array.map(changes, (change) => {
      const { part } = change;
      const [before, after] = compare(part, product, parts);
      return h.section
        .key(part)
        .class("stack")
        .children(
          fields.checkbox(chooses(part), { label: names[part], hint: saidOf(words, texts, change) }),
          h.div.children(
            h.div
              .class("was")
              .attrs({ role: "group", "aria-label": texts.permissions.before })
              .children(ValueLines(h, before)),
            h.div
              .class("becomes")
              .attrs({ role: "group", "aria-label": texts.permissions.after })
              .children(ValueLines(h, after)),
          ),
        );
    }),
    fields.optionalMoment(at, { label: own.publishAt, hint: own.publishAtHint }),
    fields.finish((at.value === null ? own.publish : own.schedule)(format.count(chosen.value.length)), back),
  );
};

const Message = UiSchema.TaggedEnum({ Published: { isPlanned: Schema.Boolean } });
const Events = UiSchema.TaggedEnum({ Published: {} });

export const Publishing = Html.component({
  name: "Publishing",
  props: Schema.Struct({
    product: ProductView,
    draft: ProductDraft,
    /** Where the page is without this form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
    optionGroups: { query: ListOptionGroups, args: () => ({}) },
    currencies: { query: ListCurrencies, args: () => ({}) },
    choices: { query: GetCatalogChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($, { isPlanned }) => {
      const { published, scheduled } = $.reads.texts.catalog.products;
      return $.emit(Events.Published()).send(ToastProvider, told(isPlanned ? scheduled : published));
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { choices, currencies, groups, optionGroups, products } = h.queries;
      const { product, draft } = h.props;
      return Loaded(h, words, AsyncResult.all({ choices, currencies, groups, optionGroups, products }), (around) =>
        PublishForm(h, {
          props: {
            subject: product.id,
            // What has its time already is chosen by whoever wants to change that.
            initial: {
              parts: Array.map(
                Array.filter(draft.changes, ({ publishAt }) => publishAt === null),
                ({ part }) => part,
              ),
              at: null,
            },
            success: null,
          },
          onEmit: { Sent: ({ values }) => Message.Published({ isPlanned: values.at !== null }) },
          view: (form) => PublishInputs(h, words, texts, form, h.props, around),
        }),
      );
    },
  })
  .pipe(
    Component.provide([
      ListProductGroups.layer,
      ListProducts.layer,
      ListOptionGroups.layer,
      ListCurrencies.layer,
      GetCatalogChoices.layer,
      PublishProduct.layer,
    ]),
  );
