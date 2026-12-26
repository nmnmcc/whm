/** What is asked at the order of a product, and kept with its services: the fields beside each other, and the one that is open. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { QuestionField } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import { Front } from "#components/Front";
import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Panes } from "#components/Panes";
import { Part } from "#components/Record";
import { Empty } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { type AskedField, FieldKey, questionOf } from "#domain/CustomFields";
import { FieldId } from "#domain/Ids";
import type { ProductView } from "#domain/Products";
import { needsName } from "#domain/TemporaryAddress";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  AddFieldForm,
  blankFor,
  EditFieldForm,
  fieldLayers,
  FieldOrder,
  fieldParts,
  filled,
  ListFields,
  newFieldInputs,
  type Open,
  Removing,
  type Whose,
} from "../setup/FieldForm.ts";
import { frameLayers, frameQueries, ProductPage } from "./Frame.ts";

/** What wsctl asks by itself, by what the product is. It is asked before all others. */
const builtIn = (
  words: Wording,
  { setup: { customFields: own } }: StaffTexts,
  product: ProductView,
): ReadonlyArray<AskedField> => {
  const asking = (key: string, name: string, rest: Pick<AskedField, "required" | "shape">): AskedField => ({
    key: FieldKey.make(key),
    name: { [words.language]: name },
    description: {},
    ...rest,
  });
  const line = { _tag: "Line", most: 253, pattern: null } as const;
  const isServer = product.kind === "server";
  // An add-on is ordered with something else, which asks all that is needed.
  if (product.place === null) return [];
  return [
    ...(needsName(product)
      ? [asking("domain", isServer ? own.hostname : own.domain, { shape: line, required: "always" })]
      : []),
    ...(isServer
      ? [asking("root_password", own.rootPassword, { shape: { _tag: "Password", pattern: null }, required: "never" })]
      : []),
  ];
};

/** The form of a field, and below it how the order looks with what the form holds now. */
const Entry = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  open: Open,
  /** All that is asked, with this field as the form has it. */
  askedWith: (field: AskedField, isAsked: boolean) => ReadonlyArray<AskedField>,
  ids: ReadonlyArray<FieldId>,
) => {
  const own = texts.setup.customFields;
  const { field } = open;
  return EditFieldForm(h, {
    key: field.id,
    props: { subject: field.id, initial: filled(field) },
    view: (form) => {
      const fields = Fields.of(h, words, form);
      const { about, choices, rules } = fieldParts(h, words, texts, form, open, "rows");
      const { description, enabled, name, required, shape, staffOnly, asked } = form.whole.value;
      const preview = askedWith(
        { key: field.key, name, description, shape, required: required ? "always" : "never" },
        enabled && asked && !staffOnly,
      );
      return fields.sections(
        Part(
          h,
          {
            title: words.translate(field.name),
            more: h.div.class("row").children(
              FieldOrder(h, {
                key: "order",
                props: { id: field.id, about: null, all: ids, label: words.translate(field.name) },
              }),
              Removing(h, words, texts, open),
            ),
          },
          about,
        ),
        choices,
        Part(h, { title: own.rules }, h.div.class("form-rows").children(h.div.children(...rules))),
        fields.save(),
        open.whose !== "addon" &&
          Part(
            h,
            { title: own.preview },
            h.div.class("form-pairs").children(
              h.fieldset
                .class("stack")
                .attr("disabled", "")
                .children(
                  ...Array.map(preview, (one, index) =>
                    QuestionField(
                      h,
                      words,
                      fields,
                      { path: `preview.${index}`, value: questionOf(one), set: () => form.whole.value },
                      one,
                    ),
                  ),
                ),
            ),
          ),
      );
    },
  });
};

const { ProductFields: productFields } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: FieldId } });

export const ProductFields = Html.component({
  name: "ProductFields",
  props: Schema.Struct({ route: StaffRoute.subset(["ProductFields"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    ...frameQueries,
    fields: { query: ListFields, args: ({ props }) => ({ query: { product: props.route.params.id } }) },
  },
})
  .make({
    init: () => null,
    update: {
      Added: ($, { id }) =>
        $.run(productFields.push({ params: $.props.route.params, search: { field: id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.customFields;
      const { params, search } = h.props.route;
      const { number } = words.format;
      const at = (next: typeof search) => StaffRoute.ProductFields.href({ params, search: next });
      const back = at({});
      return ProductPage(h, h.reads, h.queries, "ProductFields", ({ product }) => {
        // An add-on is not ordered on a page of its own, so nothing of it is asked there.
        const whose: Whose = product.place === null ? "addon" : "product";
        const usual = builtIn(words, texts, product);
        return Loaded(h, words, h.queries.fields, (all) => {
          const shown = pipe(
            Option.fromUndefinedOr(search.field),
            Option.flatMap((id) => Array.findFirst(all, (field) => field.id === id)),
            Option.orElse(() => Array.head(all)),
          );
          const isOf = (id: FieldId) => Option.exists(shown, (field) => field.id === id);
          const askedWith = (open: AskedField, isAsked: boolean): ReadonlyArray<AskedField> => [
            ...usual,
            ...Array.flatMap(all, ({ asked, description, enabled, id, key, name, required, shape, staffOnly }) =>
              isOf(id)
                ? isAsked
                  ? [open]
                  : []
                : asked && enabled && !staffOnly
                  ? [{ key, name, description, shape, required: required ? ("always" as const) : ("never" as const) }]
                  : [],
            ),
          ];
          const endOf = (field: (typeof all)[number]): string =>
            !field.enabled
              ? own.off
              : field.staffOnly || whose === "addon"
                ? own.staffOnly
                : field.required
                  ? own.required
                  : own.optional;
          return h.div.class("stack").children(
            h.div.children(
              Opening(h, { props: { label: own.add, href: at({ edit: "new" }), look: "side", icon: "add" } }),
            ),
            Front(h, {
              props: { title: search.edit === "new" ? own.add : null, name: "edit" },
              slots: {
                form: h.div.children(
                  search.edit === "new" &&
                    AddFieldForm(h, {
                      props: {
                        subject: null,
                        initial: blankFor({ _tag: "Product", productId: params.id }, whose === "addon"),
                      },
                      onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                      view: newFieldInputs(h, words, texts, {
                        back,
                        language: search.language ?? words.house,
                        open: (language) => at({ edit: "new", language }),
                        whose: () => whose,
                      }),
                    }),
                ),
              },
            }),
            Array.isReadonlyArrayEmpty(usual) && Array.isReadonlyArrayEmpty(all)
              ? Empty(h, { text: own.empty })
              : Panes(h, {
                  isEarly: true,
                  isOffered: search.field === undefined,
                  back: { label: own.title, href: back },
                  none: own.empty,
                  list: () =>
                    Lines(h, own.title, [
                      ...Array.map(usual, ({ key, name, required, shape }) => ({
                        key,
                        name: words.translate(name),
                        about: own.builtIn(own.kinds[shape._tag]),
                        end: required === "always" ? own.required : own.optional,
                      })),
                      ...Array.map(all, (field) => ({
                        key: field.id,
                        name: words.translate(field.name),
                        about: own.values(own.kinds[field.shape._tag], number(field.filled)),
                        href: at({ field: field.id }),
                        isCurrent: isOf(field.id),
                        end: endOf(field),
                      })),
                    ]),
                  entry: Option.getOrNull(
                    Option.map(shown, (field) =>
                      Entry(
                        h,
                        words,
                        texts,
                        {
                          field,
                          whose,
                          back,
                          language: search.language ?? words.house,
                          open: (language) => at({ field: field.id, language }),
                        },
                        askedWith,
                        Array.map(all, Struct.get("id")),
                      ),
                    ),
                  ),
                }),
          );
        });
      });
    },
  })
  .pipe(Component.provide([...frameLayers, ...fieldLayers]));
