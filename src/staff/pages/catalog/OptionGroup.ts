/** A group of options that some products share. */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { OptionGroupId } from "#domain/Ids";
import { OptionGroupInput } from "#domain/Options";

import { commands, queries, removals } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { OptionInputs } from "./OptionInputs.ts";
import { GetCatalogChoices, ListCurrencies, ListProductGroups, ListProducts } from "./Parts.ts";
import { namesOf } from "./ProductTable.ts";

class GetOptionGroup extends UiHttpApi.QueryService<GetOptionGroup>()("staff/GetOptionGroup", {
  ...queries,
  group: "catalog",
  endpoint: "optionGroup",
}) {}
class EditOptionGroup extends UiHttpApi.CommandService<EditOptionGroup>()("staff/EditOptionGroup", {
  ...commands,
  group: "catalog",
  endpoint: "editOptionGroup",
}) {}
class RemoveOptionGroup extends UiHttpApi.CommandService<RemoveOptionGroup>()("staff/RemoveOptionGroup", {
  ...removals,
  group: "catalog",
  endpoint: "removeOptionGroup",
}) {}

const EditForm = Form.about("OptionGroupForm", OptionGroupId, {
  input: OptionGroupInput,
  command: EditOptionGroup,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(OptionGroupInput);

const Menu = More.make("OptionGroupDeeds", OptionGroupId, {
  remove: More.doing({
    command: RemoveOptionGroup,
    args: (id) => ({ params: { id } }),
    needs: "catalog.delete",
    backTo: () => StaffRoute.Extras.href(),
  }),
});

export const OptionGroup = Html.component({
  name: "OptionGroup",
  props: Schema.Struct({ route: StaffRoute.subset(["OptionGroup"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    group: { query: GetOptionGroup, args: ({ props: { route } }) => ({ params: route.params }) },
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
    currencies: { query: ListCurrencies, args: () => ({}) },
    others: { query: GetCatalogChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog: common } = texts;
      const { currencies, group: wanted, groups, others, products } = h.queries;
      const found = AsyncResult.all({ group: wanted, data: AsyncResult.all({ currencies, groups, others, products }) });
      return LoadedPage(h, words, found, ({ data, group }) => {
        const name = words.translate(group.name);
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                about: namesOf(words, data.products, group.products),
                actions: [
                  Menu(h, {
                    props: {
                      subject: group.id,
                      entries: [
                        {
                          name: "remove",
                          label: words.messages.common.remove,
                          icon: "delete",
                          isBad: true,
                          doubt: { question: common.question(name), consequence: common.consequence },
                        },
                      ],
                    },
                  }),
                ],
              }),
              EditForm(h, {
                props: { subject: group.id, initial: filled(group) },
                view: (form) => OptionInputs(h, words, texts, form, { ...data, group, search: h.props.route.search }),
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetOptionGroup.layer,
      ListProductGroups.layer,
      ListProducts.layer,
      ListCurrencies.layer,
      GetCatalogChoices.layer,
      EditOptionGroup.layer,
      RemoveOptionGroup.layer,
    ]),
  );
