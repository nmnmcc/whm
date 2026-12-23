/** The keys with which programs of an administrator use the API. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { openapiPath } from "#domain/api/StaffSide";
import { ApiKeyId } from "#domain/Ids";
import { addressIn } from "#domain/Site";

import { commands, queries } from "../../Client.ts";
import { KeyTable } from "../../Keys.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "staffSignIn";

class ListKeys extends UiHttpApi.QueryService<ListKeys>()("staff/ListOwnKeys", {
  ...queries,
  group,
  endpoint: "keys",
}) {}
class RemoveKey extends UiHttpApi.CommandService<RemoveKey>()("staff/RemoveOwnKey", {
  ...commands,
  group,
  endpoint: "removeKey",
}) {}

const RemoveButton = Action.make("RemoveButton", ApiKeyId, {
  command: RemoveKey,
  args: (id) => ({ params: { id } }),
});

export const OwnKeys = Html.component({
  name: "OwnKeys",
  props: Schema.Struct({ route: StaffRoute.subset(["OwnKeys"]) }),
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
      const { profile, titles } = texts;
      const { keys: own } = profile;
      return Page(h, {
        props: { title: titles.OwnKeys },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: own.add, href: StaffRoute.NewKey.href() }),
            h.p(own.intro),
            h.p(h.a.attrs({ href: addressIn(visit.site, openapiPath), rel: "external" }).children(own.manual)),
            Loaded(h, words, h.queries.keys, (keys) =>
              KeyTable(h, words, texts, keys, {
                hasOwners: false,
                hasLog: visit.sees("Activities"),
                remove: (id, props) => RemoveButton(h, { key: id, props: { subject: id, ...props } }),
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListKeys.layer, RemoveKey.layer]));
