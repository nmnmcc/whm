import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import * as Order from "#components/Order";
import { Page } from "#components/Page";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import { Extension } from "#domain/Text";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListExtensions } from "./Parts.ts";

class ArrangeExtensions extends UiHttpApi.CommandService<ArrangeExtensions>()("staff/ArrangeExtensions", {
  ...commands,
  group: "catalog",
  endpoint: "arrangeExtensions",
}) {}

const ExtensionOrder = Order.make(
  "ExtensionOrder",
  { id: Extension, about: Schema.Null },
  { command: ArrangeExtensions, args: (payload) => ({ payload }) },
);

export const Extensions = Html.component({
  name: "Extensions",
  props: Schema.Struct({ route: StaffRoute.subset(["Extensions"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { extensions: { query: ListExtensions, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog: common, titles } = texts;
      const own = common.extensions;
      // The first currency is the default one.
      const [currency] = visit.site.currencies;
      const price = (amount: Amount | null) =>
        amount === null || currency === undefined ? "" : words.format.money({ amount, currency });
      const add = { label: titles.NewExtension, href: StaffRoute.NewExtension.href() };
      return Page(h, {
        props: { title: titles.Extensions },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.div.class("row").children(
              LinkButton(h, {
                label: titles.ExtensionCosts,
                href: StaffRoute.ExtensionCosts.href(),
              }),
              LinkButton(h, {
                label: titles.ChangeExtensions,
                href: StaffRoute.ChangeExtensions.href(),
              }),
              LinkButton(h, {
                label: titles.ExtensionCategories,
                href: StaffRoute.ExtensionCategories.href(),
              }),
            ),
            Loaded(h, words, h.queries.extensions, (extensions) => {
              const all = Array.map(extensions, ({ extension }) => extension);
              return h.div.class("stack").children(
                Table(h, words, {
                  rows: extensions,
                  key: ({ extension }) => extension,
                  empty: { add },
                  columns: [
                    {
                      name: own.extension,
                      cell: ({ extension, label }) =>
                        h.span
                          .class("row")
                          .children(
                            h.a
                              .attr("href", StaffRoute.Extension.href({ params: { extension } }))
                              .children(words.format.host(extension)),
                            label !== null && Status(h, "warn", words.messages.vocabulary.extensionLabel[label]),
                          ),
                    },
                    {
                      name: own.registrar,
                      cell: ({ registrar }) =>
                        registrar === null ? own.noRegistrar : moduleName(registrar, words.naming),
                    },
                    { name: own.register, isNumber: true, cell: ({ register }) => price(register) },
                    { name: own.transfer, isNumber: true, cell: ({ transfer }) => price(transfer) },
                    { name: own.renew, isNumber: true, cell: ({ renew }) => price(renew) },
                    {
                      name: words.messages.common.places.name,
                      cell: ({ extension }) =>
                        ExtensionOrder(h, {
                          key: extension,
                          props: { id: extension, about: null, all, label: words.format.host(extension) },
                        }),
                    },
                  ],
                }),
                all.length > 0 && h.p.class("faint small").children(own.perYear),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListExtensions.layer, ArrangeExtensions.layer]));
