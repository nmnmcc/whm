/** The colleagues who are there, each with the way to what they look after. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListOnlineStaff extends UiHttpApi.QueryService<ListOnlineStaff>()("staff/ListOnlineStaff", {
  ...queries,
  group: "overview",
  endpoint: "onlineStaff",
}) {}

export const StaffOnline = Html.component({
  name: "StaffOnline",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { online: { query: ListOnlineStaff, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return Loaded(h, words, h.queries.online, (online) =>
        Facts(h, [
          [
            texts.overview.online.staff,
            h.span.class("row").children(
              ...Array.map(online, ({ id, name }) =>
                h.a
                  .key(id)
                  .attr("href", StaffRoute.Queue.href({ search: { assignee: id } }))
                  .children(name),
              ),
            ),
          ],
        ]),
      );
    },
  })
  .pipe(Component.provide(ListOnlineStaff.layer));
