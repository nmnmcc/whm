/** The keys of all administrators. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { KeyList } from "../../Keys.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

export class ListKeys extends UiHttpApi.QueryService<ListKeys>()("staff/ListKeys", {
  ...queries,
  group: "admins",
  endpoint: "keys",
}) {}

export const ApiKeys = Html.component({
  name: "ApiKeys",
  props: Schema.Struct({ route: StaffRoute.subset(["ApiKeys"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { keys: { query: ListKeys, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { titles } = texts;
      return Page(h, {
        props: { title: titles.ApiKeys },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(h.a.attr("href", StaffRoute.OwnKeys.href()).children(titles.OwnKeys)),
            Loaded(h, words, h.queries.keys, (keys) =>
              KeyList(h, words, texts, keys, {
                label: titles.ApiKeys,
                hasOwners: true,
                filter: h.props.route.search.state,
                hrefOf: (id) => StaffRoute.ApiKey.href({ params: { id } }),
                listed: (state) => StaffRoute.ApiKeys.href({ search: state === undefined ? {} : { state } }),
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListKeys.layer));
