import { Array, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import { LoadedPage } from "#components/Loaded";
import * as Order from "#components/Order";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { Extension as ExtensionName } from "#domain/Text";

import { commands, queries, removals } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { EditExtension, EditForm, ExtensionInputs, filled } from "./ExtensionForm.ts";
import { GetCatalogChoices, ListCurrencies, ListExtensions } from "./Parts.ts";

class GetExtension extends UiHttpApi.QueryService<GetExtension>()("staff/GetExtension", {
  ...queries,
  group: "catalog",
  endpoint: "extension",
}) {}
class RemoveExtension extends UiHttpApi.CommandService<RemoveExtension>()("staff/RemoveExtension", {
  ...removals,
  group: "catalog",
  endpoint: "removeExtension",
}) {}

const RemoveButton = Action.make("RemoveButton", ExtensionName, {
  command: RemoveExtension,
  needs: "catalog.delete",
  args: (extension) => ({ params: { extension } }),
  backTo: () => StaffRoute.Extensions.href(),
});

class ArrangeExtensions extends UiHttpApi.CommandService<ArrangeExtensions>()("staff/ArrangeExtensions", {
  ...commands,
  group: "catalog",
  endpoint: "arrangeExtensions",
}) {}

/** Its place in the store. */
const ExtensionOrder = Order.make(
  "ExtensionOrder",
  { id: ExtensionName, about: Schema.Null },
  { command: ArrangeExtensions, args: (payload) => ({ payload }) },
);

export const Extension = Html.component({
  name: "Extension",
  props: Schema.Struct({ route: StaffRoute.subset(["Extension"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    extension: { query: GetExtension, args: ({ props: { route } }) => ({ params: route.params }) },
    currencies: { query: ListCurrencies, args: () => ({}) },
    others: { query: GetCatalogChoices, args: () => ({}) },
    listed: { query: ListExtensions, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { currencies, extension: wanted, others } = h.queries;
      const found = AsyncResult.all({
        wanted,
        listed: h.queries.listed,
        data: AsyncResult.all({ currencies, others }),
      });
      return LoadedPage(h, words, found, ({ data, listed, wanted: { extension, ...edited } }) =>
        Page(h, {
          props: { title: extension },
          view: (page) =>
            h.section.class("stack").children(
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  listed.length > 1 &&
                    ExtensionOrder(h, {
                      props: {
                        id: extension,
                        about: null,
                        all: Array.map(listed, Struct.get("extension")),
                        label: words.format.host(extension),
                      },
                    }),
                  RemoveButton(h, {
                    props: {
                      subject: extension,
                      label: words.messages.common.remove,
                      look: "bad",
                      doubt: { question: texts.catalog.question(extension), consequence: texts.catalog.consequence },
                    },
                  }),
                ],
              }),
              EditForm(h, {
                props: { subject: extension, initial: filled(edited) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.sections(...ExtensionInputs(h, words, texts, form, fields, { ...data, extension }));
                },
              }),
            ),
        }),
      );
    },
  })
  .pipe(
    Component.provide([
      GetExtension.layer,
      ListExtensions.layer,
      ArrangeExtensions.layer,
      ListCurrencies.layer,
      GetCatalogChoices.layer,
      EditExtension.layer,
      RemoveExtension.layer,
    ]),
  );
