/** An event on its way through a hook: what was sent, and what came back each time. */
import { Array, Duration, Option, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Event } from "#domain/Hooks";
import { HookDeliveryId } from "#domain/Ids";
import { activityText } from "#localization/ActivityText";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { commandOf } from "./Curl.ts";
import { DeliveryBadge } from "./HookForm.ts";

const group = "hooks";

class GetDelivery extends UiHttpApi.QueryService<GetDelivery>()("staff/GetDelivery", {
  ...queries,
  group,
  endpoint: "delivery",
}) {}
class SendAgain extends UiHttpApi.CommandService<SendAgain>()("staff/SendAgain", {
  ...commands,
  group,
  endpoint: "sendAgain",
}) {}

const AgainButton = Action.make("AgainButton", HookDeliveryId, {
  command: SendAgain,
  args: (id) => ({ params: { id } }),
});

const written = Schema.encodeOption(Schema.fromJsonString(Schema.toCodecJson(Event), { space: 2 }));

export const HookDelivery = Html.component({
  name: "HookDelivery",
  props: Schema.Struct({ route: StaffRoute.subset(["HookDelivery"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { delivery: { query: GetDelivery, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { hooks: own, logs, titles } = texts;
      const { common } = words.messages;
      return LoadedPage(h, words, h.queries.delivery, (delivery) => {
        const { attempts, createdAt, event, hook, id, nextAt } = delivery;
        const { customer } = event;
        const json = Option.getOrNull(written(event));
        return Page(h, {
          props: { title: titles.HookDelivery },
          view: (page) =>
            h.section.class("stack-l stack").children(
              Head(h, {
                title: page.title(h.h1),
                state: DeliveryBadge(h, texts, { ...delivery, attempts: attempts.length }),
                about: activityText(words, event.activity),
                actions: [
                  AgainButton(h, { props: { subject: id, label: own.resend, success: own.resent, look: "main" } }),
                  hook.place.channel === "Program" &&
                    json !== null &&
                    Copyable(h, { props: { text: commandOf(hook.place.name, event.id, json), label: own.curl } }),
                ],
              }),
              Figures(h, [
                [titles.Hook, h.a.attr("href", StaffRoute.Hook.href({ params: { id: hook.id } })).children(hook.name)],
                [
                  own.customer,
                  customer === null
                    ? "–"
                    : visit.sees("Customer")
                      ? h.a
                          .attr("href", StaffRoute.Customer.href({ params: { id: customer.id } }))
                          .children(customer.name)
                      : customer.name,
                ],
                [logs.when, Moment(h, words, createdAt)],
                [own.next, nextAt === null ? "–" : Moment(h, words, nextAt)],
              ]),
              h.div.class("columns columns-l").children(
                Part(
                  h,
                  { title: own.attempts },
                  Table(h, words, {
                    // The last one says how it stands.
                    rows: Array.reverse(Array.map(attempts, (attempt, index) => ({ ...attempt, number: index + 1 }))),
                    key: ({ number }) => `${number}`,
                    empty: { text: own.noAttempts, add: null },
                    columns: [
                      { name: own.number, isNumber: true, cell: ({ number }) => words.format.number(number) },
                      { name: logs.when, cell: ({ at }) => Moment(h, words, at) },
                      {
                        name: own.answer,
                        cell: ({ answer, status }) =>
                          h.div.children(
                            status === null ? own.noAnswer : `HTTP ${status}`,
                            h.div.class("written small").children(answer),
                          ),
                      },
                      {
                        name: own.took,
                        isNumber: true,
                        cell: ({ took }) => words.format.duration(Duration.millis(took)),
                      },
                    ],
                  }),
                ),
                Part(
                  h,
                  {
                    title: own.content,
                    more: json !== null && Copyable(h, { props: { text: json, label: common.copy } }),
                  },
                  json !== null && h.pre(json),
                ),
              ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetDelivery.layer, SendAgain.layer]));
