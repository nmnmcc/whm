/** The products in the groups and the order of the store, with what they cost, how many have them and what they bring in. */
import { Array, Option, pipe, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Empty } from "#components/Show";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { ProductId } from "#domain/Ids";
import type { ProductEntry } from "#domain/Products";
import { PayType, type ProductStatus, Setup } from "#domain/Vocabulary";

import { StaffRoute } from "../../routes.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { NewProduct } from "./NewProduct.ts";
import { ListProductGroups, ListProducts, type Shelves } from "./Parts.ts";
import { ArrangeProducts, GetProductIncomes, incomeOf, ProductTable } from "./ProductTable.ts";

const { Product: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Started: { id: ProductId } });

export const Products = Html.component({
  name: "Products",
  props: Schema.Struct({ route: StaffRoute.subset(["Products"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
    incomes: { query: GetProductIncomes, args: ({ reads: { visit } }) => (visit.may("reports") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Started: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, titles } = texts;
      const own = catalog.products;
      const { format, messages, translate } = words;
      const { edit, ...search } = h.props.route.search;
      const at = (next: typeof h.props.route.search) => StaffRoute.Products.href({ search: next });
      const back = at(search);
      const add = { label: own.add, href: at({ ...search, edit: "new" }) };
      const mayChange = visit.may("catalog.change");
      const incomes = Option.getOrNull(AsyncResult.value(h.queries.incomes));

      const sought = String.toLowerCase(String.trim(search.search ?? ""));
      const isWanted = ({ name, payType, place, setup, status }: ProductEntry) =>
        (search.status === undefined || status === search.status) &&
        (search.setup === undefined || setup === search.setup) &&
        (search.payType === undefined || payType === search.payType) &&
        (search.groupId === undefined || place?.groupId === search.groupId) &&
        String.includes(sought)(String.toLowerCase(translate(name)));

      const list = ({ groups, products: all }: Shelves) => {
        // Those that are sold with others have a list of their own.
        const products = Array.filter(all, ({ place }) => place !== null);
        const wanted = Array.filter(products, isWanted);
        const count = (status: ProductStatus) => Array.filter(products, (one) => one.status === status).length;
        const shelves = pipe(
          groups,
          Array.map((group) => ({ group, rows: Array.filter(wanted, ({ place }) => place?.groupId === group.id) })),
          // A group without products is told of too, but not where something is looked for.
          Array.filter(({ rows }) => rows.length > 0 || wanted.length === products.length),
        );
        if (Array.isReadonlyArrayEmpty(groups)) return Empty(h, { text: own.none, add });
        return h.div.class("stack stack-l").children(
          Figures(h, [
            [catalog.status.listed, format.number(count("listed"))],
            [titles.Services, format.number(Array.reduce(products, 0, (sum, { services }) => sum + services))],
            [own.income, incomes === null ? null : format.money(incomeOf(incomes, products))],
          ]),
          Views(
            h,
            catalog.state,
            stateViews(words, {
              names: catalog.status,
              counts: {
                draft: count("draft"),
                listed: count("listed"),
                unlisted: count("unlisted"),
                retired: count("retired"),
              },
              now: search.status,
              href: (status) => at({ ...Struct.omit(search, ["status"]), ...(status === undefined ? {} : { status }) }),
            }),
          ),
          Filter(
            h,
            FilterText({ label: catalog.name, name: "search", value: search.search }),
            FilterChoice({
              label: own.group,
              name: "groupId",
              value: search.groupId,
              options: Array.map(groups, ({ id, name }) => ({ value: id, label: translate(name) })),
            }),
            FilterChoice({
              label: own.when,
              name: "setup",
              value: search.setup,
              options: Array.map(Setup.literals, (value) => ({ value, label: messages.vocabulary.setup[value] })),
            }),
            FilterChoice({
              label: own.payType,
              name: "payType",
              value: search.payType,
              options: Array.map(PayType.literals, (value) => ({ value, label: messages.vocabulary.payType[value] })),
            }),
          ),
          Array.isReadonlyArrayEmpty(shelves)
            ? Empty(h, { text: messages.common.nothing })
            : h.div.class("stack stack-l").children(
                ...Array.map(shelves, ({ group, rows }) =>
                  h.div.key(group.id).children(
                    Part(
                      h,
                      {
                        title: translate(group.name),
                        more:
                          mayChange &&
                          h.a
                            .attr("href", StaffRoute.ProductGroups.href({ search: { edit: group.id } }))
                            .children(catalog.groups.edit),
                      },
                      ProductTable(h, words, texts, rows, {
                        visit,
                        incomes,
                        isWhole: wanted.length === products.length,
                        empty: { text: own.none, add: null },
                      }),
                    ),
                  ),
                ),
              ),
        );
      };

      return Page(h, {
        props: { title: titles.Products },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, { key: "product", props: { ...add, look: "main", icon: "add" } }),
                Opening(h, {
                  key: "group",
                  props: {
                    label: catalog.groups.add,
                    href: StaffRoute.ProductGroups.href({ search: { edit: "new" } }),
                  },
                }),
                visit.sees("ImportPackages") &&
                  LinkButton(h, { label: titles.ImportPackages, href: StaffRoute.ImportPackages.href(), look: "side" }),
              ],
            }),
            Front(h, {
              props: { title: edit === "new" ? own.add : null, name: "edit" },
              slots: {
                form:
                  edit === "new"
                    ? NewProduct(h, {
                        props: { isAddon: false, status: "draft", back },
                        onEmit: { Started: ({ id }) => Message.Started({ id }) },
                      })
                    : null,
              },
            }),
            Loaded(h, words, AsyncResult.all({ groups: h.queries.groups, products: h.queries.products }), list),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListProductGroups.layer,
      ListProducts.layer,
      GetProductIncomes.layer,
      ArrangeProducts.layer,
      PatchAddress.layer,
    ]),
  );
