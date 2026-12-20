import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { AddonId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AddonInputs, EditAddon, EditForm, filled } from "./AddonForm.ts";
import { ListCurrencies, ListProductGroups, ListProducts } from "./Parts.ts";

class GetAddon extends UiHttpApi.QueryService<GetAddon>()("staff/GetAddon", {
  ...queries,
  group: "catalog",
  endpoint: "addon",
}) {}
class RemoveAddon extends UiHttpApi.CommandService<RemoveAddon>()("staff/RemoveAddon", {
  ...commands,
  group: "catalog",
  endpoint: "removeAddon",
}) {}

const RemoveButton = Action.make("RemoveButton", AddonId, {
  command: RemoveAddon,
  needs: "catalog.delete",
  args: (id) => ({ params: { id } }),
});

const { Addons: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Removed: {} });

export const Addon = Html.component({
  name: "Addon",
  props: Schema.Struct({ route: StaffRoute.subset(["Addon"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    addon: { query: GetAddon, args: ({ props: { route } }) => ({ params: route.params }) },
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
    currencies: { query: ListCurrencies, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog: common } = texts;
      const { addon: wanted, currencies, groups, products } = h.queries;
      const found = AsyncResult.all({ addon: wanted, data: AsyncResult.all({ currencies, groups, products }) });
      return LoadedPage(h, words, found, ({ addon, data }) => {
        const name = words.translate(addon.name);
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack").children(
              h.div.class("row-apart").children(
                page.title(h.h1),
                RemoveButton(h, {
                  props: {
                    subject: addon.id,
                    label: words.messages.common.remove,
                    look: "bad",
                    doubt: { question: common.question(name), consequence: common.consequence },
                  },
                  onEmit: { Done: () => Message.Removed() },
                }),
              ),
              EditForm(h, {
                props: { subject: addon.id, initial: filled(addon) },
                view: (form) => AddonInputs(h, words, texts, form, data),
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetAddon.layer,
      ListProductGroups.layer,
      ListProducts.layer,
      ListCurrencies.layer,
      EditAddon.layer,
      RemoveAddon.layer,
    ]),
  );
