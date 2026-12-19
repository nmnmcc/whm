/** The payment methods that processors keep for the customer. */
import { Schema, String } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { PayMethodId } from "#domain/Ids";
import { gateways } from "#domain/Modules";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListPayMethods extends UiHttpApi.QueryService<ListPayMethods>()("customer/ListPayMethods", {
  ...queries,
  group: "billing",
  endpoint: "payMethods",
}) {}
class PreferPayMethod extends UiHttpApi.CommandService<PreferPayMethod>()("customer/PreferPayMethod", {
  ...commands,
  group: "billing",
  endpoint: "preferPayMethod",
}) {}
class RemovePayMethod extends UiHttpApi.CommandService<RemovePayMethod>()("customer/RemovePayMethod", {
  ...commands,
  group: "billing",
  endpoint: "removePayMethod",
}) {}

const PreferButton = Action.make("PreferButton", PayMethodId, {
  command: PreferPayMethod,
  args: (id) => ({ params: { id } }),
});
const RemoveButton = Action.make("RemoveButton", PayMethodId, {
  command: RemovePayMethod,
  args: (id) => ({ params: { id } }),
});

export const PayMethods = Html.component({
  name: "PayMethods",
  props: Schema.Struct({ route: CustomerRoute.subset(["PayMethods"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { methods: { query: ListPayMethods, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, document } = words.messages;
      const { payMethods: own } = texts.billing;
      return Page(h, {
        props: { title: texts.titles.PayMethods },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.methods, (methods) =>
              h.div.class("stack").children(
                methods.length > 0 && h.p(own.intro),
                Table(h, words, {
                  rows: methods,
                  key: ({ id }) => id,
                  empty: own.empty,
                  columns: [
                    {
                      name: own.method,
                      cell: ({ gateway, label }) =>
                        h.div(label, h.div.class("small faint").children(gateways[gateway].label)),
                    },
                    {
                      name: document.validUntil,
                      needsName: true,
                      // Both are written as a year and a month, which sort as they follow each other.
                      cell: ({ expires }) =>
                        expires === ""
                          ? null
                          : h.div
                              .class("row")
                              .children(
                                words.format.month(CalendarDate.make(`${expires}-01`)),
                                expires < String.slice(0, 7)(words.today) && Badge(h, "bad", own.expired),
                              ),
                    },
                    {
                      name: null,
                      cell: ({ id, isDefault, label }) =>
                        h.div.class("row").children(
                          isDefault
                            ? Badge(h, "good", own.isDefault)
                            : PreferButton(h, { key: id, props: { subject: id, label: own.prefer, look: "plain" } }),
                          RemoveButton(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: common.remove,
                              look: "plain",
                              doubt: { question: own.question(label), consequence: own.consequence },
                            },
                          }),
                        ),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPayMethods.layer, PreferPayMethod.layer, RemovePayMethod.layer]));
