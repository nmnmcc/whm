/** All custom fields: what is asked of customers, at the orders of products and in the tickets of departments. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Editing, Heading } from "#components/Editing";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Rights } from "#components/Rights";
import { Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { FieldOwner, type FieldView } from "#domain/CustomFields";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProducts } from "../catalog/Parts.ts";
import { ListDepartments } from "../support/Desk.ts";
import {
  AddFieldForm,
  blankFor,
  FieldFront,
  fieldLayers,
  FieldOrder,
  FieldSwitch,
  ListFields,
  newFieldInputs,
  type Taker,
  whoseOf,
} from "./FieldForm.ts";

const { CustomFields: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

const isSame = Schema.toEquivalence(FieldOwner);

/** Those that have an order with a field. */
const siblingsOf = (fields: ReadonlyArray<FieldView>, { owner }: FieldView) =>
  Array.map(
    Array.filter(fields, (one) => isSame(one.owner, owner)),
    Struct.get("id"),
  );

export const CustomFields = Html.component({
  name: "CustomFields",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomFields"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, rights: Rights },
  queries: {
    fields: { query: ListFields, args: () => ({ query: {} }) },
    departments: { query: ListDepartments, args: () => ({}) },
    products: {
      query: ListProducts,
      // They are only asked for a new field, which can be one of a product for those who may change that.
      args: ({ props, reads: { visit } }) =>
        props.route.search.edit === "new" && visit.may("catalog.change") ? {} : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ search: Struct.omit($.props.route.search, ["edit"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { rights, texts, visit, words } = h.reads;
      const own = texts.setup.customFields;
      const { catalog, titles } = texts;
      const { common } = words.messages;
      const { number } = words.format;
      const { department: departmentId, edit, language = words.house, ...search } = h.props.route.search;
      const listed = Struct.omit(h.props.route.search, ["edit", "language"]);
      const at = (next: typeof h.props.route.search) => StaffRoute.CustomFields.href({ search: next });
      const back = at(listed);
      /** Which of them the page shows. */
      const of = departmentId === undefined ? search.of : "Department";
      return LoadedPage(
        h,
        words,
        AsyncResult.all({ departments: h.queries.departments, all: h.queries.fields }),
        ({ all, departments }) => {
          const fields = Array.filter(
            all,
            ({ owner }) =>
              (of === undefined || owner._tag === of) &&
              (departmentId === undefined || (owner._tag === "Department" && owner.departmentId === departmentId)),
          );
          const department = Array.findFirst(departments, ({ id }) => id === departmentId);
          const ownerName = ({ owner, ownerName: name }: FieldView): string =>
            name === null
              ? titles.Customers
              : owner._tag === "Department"
                ? own.ofTickets(words.translate(name))
                : words.translate(name);
          const products = Option.getOrElse(AsyncResult.value(h.queries.products), () => []);
          const takers: ReadonlyArray<Taker> = [
            { owner: { _tag: "Customers" }, label: titles.Customers },
            ...Array.map(departments, ({ id, name }) => ({
              owner: { _tag: "Department" as const, departmentId: id },
              label: own.ofTickets(words.translate(name)),
            })),
            ...Array.map(products, ({ id, name }) => ({
              owner: { _tag: "Product" as const, productId: id },
              label: words.translate(name),
            })),
          ];
          /** An add-on asks nothing by itself, which only the list of products tells. */
          const isAddon = (id: string) =>
            Array.some(products, (product) => product.id === id && product.place === null);
          const count = (tag: FieldView["owner"]["_tag"]) =>
            Array.filter(all, ({ owner }) => owner._tag === tag).length;
          const views = [
            ["Customers", titles.Customers],
            ["Department", titles.Tickets],
            ["Product", titles.Products],
          ] as const;

          return Page(h, {
            props: { title: titles.CustomFields },
            view: (page) =>
              h.section.class("stack").children(
                Heading(
                  h,
                  page.title(h.h1),
                  { label: own.add, href: at({ ...listed, edit: "new" }) },
                  Option.getOrUndefined(Option.map(department, ({ name }) => words.translate(name))),
                ),
                Editing(h, edit, all, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddFieldForm(h, {
                        props: {
                          subject: null,
                          initial: blankFor(
                            departmentId === undefined ? { _tag: "Customers" } : { _tag: "Department", departmentId },
                          ),
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: newFieldInputs(h, words, texts, {
                          back,
                          language,
                          open: (next) => at({ ...listed, edit: "new", language: next }),
                          takers,
                          whose: (owner) =>
                            owner._tag === "Product" && isAddon(owner.productId) ? "addon" : whoseOf(owner),
                        }),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (field) =>
                      FieldFront(
                        h,
                        words,
                        texts,
                        {
                          field,
                          whose: whoseOf(field.owner),
                          back,
                          language,
                          open: (next) => at({ ...listed, edit: field.id, language: next }),
                        },
                        () => Message.Saved(),
                      ),
                  },
                }),
                Views(h, own.owner, [
                  { label: common.all, count: number(all.length), href: at({}), isCurrent: of === undefined },
                  ...Array.map(views, ([tag, label]) => ({
                    label,
                    count: number(count(tag)),
                    href: at({ of: tag }),
                    isCurrent: of === tag,
                  })),
                ]),
                Table(h, words, {
                  rows: fields,
                  key: Struct.get("id"),
                  empty: { text: own.empty, add: null },
                  columns: [
                    {
                      name: own.name,
                      cell: (field) => {
                        const { id, key, name, owner, staffOnly } = field;
                        // Where the order is shown there is no room for a column of owners.
                        const isOwnerSaid = of !== undefined && of !== "Customers";
                        return h.div.children(
                          h.a
                            .attr(
                              "href",
                              // Those of a product are changed where the rest of it is.
                              owner._tag === "Product"
                                ? StaffRoute.ProductFields.href({
                                    params: { id: owner.productId },
                                    search: { field: id },
                                  })
                                : at({ ...listed, edit: id }),
                            )
                            .children(words.translate(name)),
                          h.div
                            .class("faint small")
                            .children(
                              h.code(key),
                              isOwnerSaid && ` · ${ownerName(field)}`,
                              staffOnly && ` · ${own.staffOnly}`,
                            ),
                        );
                      },
                    },
                    ...(of === undefined ? [{ name: own.owner, cell: ownerName }] : []),
                    { name: own.kind, isShort: true, cell: ({ shape }) => own.kinds[shape._tag] },
                    { name: own.required, cell: ({ required }) => (required ? common.yes : common.no) },
                    {
                      name: own.filled,
                      isNumber: true,
                      cell: ({ among, filled }) => catalog.options.shareOf(number(filled), number(among)),
                    },
                    ...(of === undefined
                      ? []
                      : [
                          {
                            name: common.places.name,
                            cell: (field: FieldView) =>
                              FieldOrder(h, {
                                key: field.id,
                                props: {
                                  id: field.id,
                                  about: null,
                                  all: siblingsOf(fields, field),
                                  label: words.translate(field.name),
                                },
                              }),
                          },
                        ]),
                    {
                      name: own.enabled,
                      cell: (field) =>
                        FieldSwitch(h, {
                          key: field.id,
                          props: {
                            subject: { id: field.id, field },
                            id: field.id,
                            isOn: field.enabled,
                            isOff: !(field.owner._tag === "Product"
                              ? visit.may("catalog.change")
                              : rights.may("settings.change")),
                            label: common.about(words.translate(field.name), own.enabled),
                            isBare: true,
                            told: { on: own.switchedOn, off: own.switchedOff },
                          },
                        }),
                    },
                  ],
                }),
              ),
          });
        },
      );
    },
  })
  .pipe(Component.provide([...fieldLayers, ListDepartments.layer, ListProducts.layer]));
