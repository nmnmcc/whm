/** Who is told of what happens: programs, the channels of a chat, and people by mail. */
import { Array, pipe, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { openapiPath } from "#domain/api/StaffSide";
import type { EventName } from "#domain/Hooks";
import { addressIn } from "#domain/Site";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { HookState } from "./HookForm.ts";

class ListHooks extends UiHttpApi.QueryService<ListHooks>()("staff/ListHooks", {
  ...queries,
  group: "hooks",
  endpoint: "list",
}) {}

/** How many events are named in the list. */
const told = 3;

export const Hooks = Html.component({
  name: "Hooks",
  props: Schema.Struct({ route: StaffRoute.subset(["Hooks"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { hooks: { query: ListHooks, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { hooks: own, setup, titles } = texts;
      const { number } = words.format;

      const summary = (events: ReadonlyArray<EventName>) =>
        pipe(
          Array.map(Array.take(events, told), (name) => own.name[name]),
          (names) => (events.length > told ? [...names, own.more(number(events.length - told))] : names),
          Array.map((text, index) => h.div.key(`${index}`).class("small").children(text)),
        );

      const add = { label: titles.NewHook, href: StaffRoute.NewHook.href() };
      return Page(h, {
        props: { title: titles.Hooks },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            h.p(own.intro),
            h.p(h.a.attrs({ href: addressIn(visit.site, openapiPath), rel: "external" }).children(own.manual)),
            Loaded(h, words, h.queries.hooks, (hooks) =>
              Table(h, words, {
                rows: hooks,
                key: ({ id }) => id,
                empty: { text: own.none, add: null },
                columns: [
                  {
                    name: setup.name,
                    cell: ({ id, name }) => h.a.attr("href", StaffRoute.Hook.href({ params: { id } })).children(name),
                  },
                  {
                    name: own.to,
                    cell: ({ place }) =>
                      h.div(own.channels[place.channel], h.div.class("faint small").children(place.name)),
                  },
                  { name: own.tells, cell: ({ events }) => h.div(...summary(events)) },
                  { name: own.state, cell: (hook) => HookState(h, texts, hook) },
                ],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListHooks.layer));
