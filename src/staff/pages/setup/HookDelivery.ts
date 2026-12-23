/** An event on its way through a hook: what was sent, and what came back each time. */
import { Option, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Event } from "#domain/Hooks";
import { HookDeliveryId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { activityText } from "../logs/ActivityText.ts";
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
  reads: { words: Words, texts: Texts },
  queries: { delivery: { query: GetDelivery, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { hooks: own, logs, titles } = texts;
      return LoadedPage(h, words, h.queries.delivery, ({ attempts, createdAt, event, hook, id, status }) =>
        Page(h, {
          props: { title: titles.HookDelivery },
          view: (page) =>
            h.section.class("stack-l stack").children(
              h.div.class("stack").children(
                Head(h, {
                  title: page.title(h.h1),
                  state: DeliveryBadge(h, texts, status),
                  actions: [AgainButton(h, { props: { subject: id, label: own.resend, success: own.resent } })],
                }),
                h.p(h.strong(activityText({ texts, words }, event.activity))),
                Facts(h, [
                  [
                    titles.Hook,
                    h.a.attr("href", StaffRoute.Hook.href({ params: { id: hook.id } })).children(hook.name),
                  ],
                  [own.customer, event.customer?.name ?? null],
                  [logs.when, Moment(h, words, createdAt)],
                ]),
              ),
              h.section.class("stack").children(
                h.h2(own.attempts),
                Table(h, words, {
                  rows: attempts,
                  key: ({ at }) => `${at.epochMilliseconds}`,
                  empty: { text: own.noAttempts, add: null },
                  columns: [
                    { name: logs.when, cell: ({ at }) => Moment(h, words, at) },
                    { name: own.state, cell: ({ status: code }) => (code === null ? own.noAnswer : `${code}`) },
                    { name: own.answer, cell: ({ answer }) => h.div.class("written small").children(answer) },
                  ],
                }),
              ),
              h.section
                .class("stack")
                .children(
                  h.h2(own.content),
                  Option.match(written(event), { onNone: () => null, onSome: (json) => h.pre(json) }),
                ),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([GetDelivery.layer, SendAgain.layer]));
