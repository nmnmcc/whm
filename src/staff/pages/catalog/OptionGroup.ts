import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { OptionGroupId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { EditForm, EditOptionGroup, filled, OptionGroupInputs } from "./OptionGroupForm.ts";
import { GetCatalogChoices, ListCurrencies, ListProductGroups, ListProducts } from "./Parts.ts";

class GetOptionGroup extends UiHttpApi.QueryService<GetOptionGroup>()("staff/GetOptionGroup", {
  ...queries,
  group: "catalog",
  endpoint: "optionGroup",
}) {}
class RemoveOptionGroup extends UiHttpApi.CommandService<RemoveOptionGroup>()("staff/RemoveOptionGroup", {
  ...commands,
  group: "catalog",
  endpoint: "removeOptionGroup",
}) {}

const RemoveButton = Action.make("RemoveButton", OptionGroupId, {
  command: RemoveOptionGroup,
  needs: "catalog.delete",
  args: (id) => ({ params: { id } }),
});

const { OptionGroups: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Removed: {}, Toggled: { id: Schema.String } });

export const OptionGroup = Html.component({
  name: "OptionGroup",
  props: Schema.Struct({ route: StaffRoute.subset(["OptionGroup"]) }),
  /** The options and values that are open. */
  model: Schema.Struct({ open: Schema.Array(Schema.String) }),
  message: Message,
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
    init: () => ({ open: [] }),
    update: {
      Removed: ($) => $.run(list.push().pipe(Command.asNoop)),
      Toggled: ({ model: { open } }, { id }) => ({
        open: Array.contains(open, id) ? Array.filter(open, (other) => other !== id) : [...open, id],
      }),
    },
    view: (h, { open }) => {
      const { texts, words } = h.reads;
      const { catalog: common } = texts;
      const { currencies, group: wanted, groups, others, products } = h.queries;
      const found = AsyncResult.all({ group: wanted, data: AsyncResult.all({ currencies, groups, others, products }) });
      return LoadedPage(h, words, found, ({ data, group }) => {
        const name = words.translate(group.name);
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack").children(
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  RemoveButton(h, {
                    props: {
                      subject: group.id,
                      label: words.messages.common.remove,
                      look: "bad",
                      doubt: { question: common.question(name), consequence: common.consequence },
                    },
                    onEmit: { Done: () => Message.Removed() },
                  }),
                ],
              }),
              EditForm(h, {
                props: { subject: group.id, initial: filled(group) },
                view: (form) =>
                  OptionGroupInputs(h, words, texts, form, data, { open, toggled: (id) => Message.Toggled({ id }) }),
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
