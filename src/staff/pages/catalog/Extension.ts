import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { Extension as ExtensionName } from "#domain/Text";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { EditExtension, EditForm, ExtensionInputs, filled } from "./ExtensionForm.ts";
import { GetCatalogChoices, ListCurrencies } from "./Parts.ts";

class GetExtension extends UiHttpApi.QueryService<GetExtension>()("staff/GetExtension", {
  ...queries,
  group: "catalog",
  endpoint: "extension",
}) {}
class RemoveExtension extends UiHttpApi.CommandService<RemoveExtension>()("staff/RemoveExtension", {
  ...commands,
  group: "catalog",
  endpoint: "removeExtension",
}) {}

const RemoveButton = Action.make("RemoveButton", ExtensionName, {
  command: RemoveExtension,
  args: (extension) => ({ params: { extension } }),
});

const { Extensions: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Removed: {} });

export const Extension = Html.component({
  name: "Extension",
  props: Schema.Struct({ route: StaffRoute.subset(["Extension"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    extension: { query: GetExtension, args: ({ props: { route } }) => ({ params: route.params }) },
    currencies: { query: ListCurrencies, args: () => ({}) },
    others: { query: GetCatalogChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { currencies, extension: wanted, others } = h.queries;
      const found = AsyncResult.all({ wanted, data: AsyncResult.all({ currencies, others }) });
      return LoadedPage(h, words, found, ({ data, wanted: { extension, ...edited } }) =>
        Page(h, {
          props: { title: extension },
          view: (page) =>
            h.section.class("stack").children(
              h.div.class("row-apart").children(
                page.title(h.h1),
                RemoveButton(h, {
                  props: {
                    subject: extension,
                    label: words.messages.common.remove,
                    look: "bad",
                    doubt: { question: texts.catalog.question(extension), consequence: texts.catalog.consequence },
                  },
                  onEmit: { Done: () => Message.Removed() },
                }),
              ),
              EditForm(h, {
                props: { subject: extension, initial: filled(edited) },
                view: (form) =>
                  form
                    .root(h.form.class("stack stack-l"))
                    .children(
                      ...ExtensionInputs(h, words, texts, form, Fields.of(h, words, form), { ...data, extension }),
                    ),
              }),
            ),
        }),
      );
    },
  })
  .pipe(
    Component.provide([
      GetExtension.layer,
      ListCurrencies.layer,
      GetCatalogChoices.layer,
      EditExtension.layer,
      RemoveExtension.layer,
    ]),
  );
