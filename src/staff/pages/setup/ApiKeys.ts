/** The keys of all administrators. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { ApiKeyId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { KeyTable } from "../../Keys.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "admins";

class ListKeys extends UiHttpApi.QueryService<ListKeys>()("staff/ListKeys", { ...queries, group, endpoint: "keys" }) {}
class RemoveKey extends UiHttpApi.CommandService<RemoveKey>()("staff/RemoveKey", {
  ...commands,
  group,
  endpoint: "removeKey",
}) {}

const RemoveButton = Action.make("RemoveButton", ApiKeyId, {
  command: RemoveKey,
  needs: "admins.delete",
  args: (id) => ({ params: { id } }),
});

export const ApiKeys = Html.component({
  name: "ApiKeys",
  props: Schema.Struct({ route: StaffRoute.subset(["ApiKeys"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { keys: { query: ListKeys, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { setup, titles } = texts;
      return Page(h, {
        props: { title: titles.ApiKeys },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(setup.keys.intro, " ", h.a.attr("href", StaffRoute.OwnKeys.href()).children(titles.OwnKeys)),
            Loaded(h, words, h.queries.keys, (keys) =>
              KeyTable(h, words, texts, keys, {
                hasOwners: true,
                hasLog: visit.sees("Activities"),
                remove: (id, props) => RemoveButton(h, { key: id, props: { subject: id, ...props } }),
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListKeys.layer, RemoveKey.layer]));
