/** How the groups of servers choose the server for a new service, which staff can switch. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { type Filling, ServerGroup } from "#domain/Servers";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class ListServerGroups extends UiHttpApi.QueryService<ListServerGroups>()("staff/ListServerGroups", {
  ...queries,
  group: "setup",
  endpoint: "serverGroups",
}) {}
class SaveServerGroup extends UiHttpApi.CommandService<SaveServerGroup>()("staff/SaveServerGroup", {
  ...commands,
  group: "setup",
  endpoint: "saveServerGroup",
}) {}

const FillButton = Action.make("FillButton", ServerGroup, {
  command: SaveServerGroup,
  args: (payload) => ({ payload }),
});

const otherThan: Readonly<Record<Filling, Filling>> = { emptiest: "inTurn", inTurn: "emptiest" };

export const ServerGroups = Html.component({
  name: "ServerGroups",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { groups: { query: ListServerGroups, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.servers;
      // Without groups, or before they are known, there is nothing to say.
      const groups = Option.getOrElse(AsyncResult.value(h.queries.groups), () => []);
      return h.section.class("stack").children(
        ...(Array.isReadonlyArrayEmpty(groups)
          ? []
          : [
              h.h2(own.groups),
              h.p(own.groupsHint),
              Table(h, words, {
                rows: groups,
                key: ({ name }) => name,
                empty: { add: null },
                columns: [
                  { name: own.group, cell: ({ name }) => name },
                  { name: own.filling, cell: ({ filling }) => own.fillings[filling], needsName: true },
                  {
                    name: null,
                    cell: ({ filling, name }) =>
                      FillButton(h, {
                        key: name,
                        props: {
                          subject: { name, filling: otherThan[filling] },
                          label: own.fillAs[otherThan[filling]],
                          success: own.filled,
                        },
                      }),
                  },
                ],
              }),
            ]),
      );
    },
  })
  .pipe(Component.provide([ListServerGroups.layer, SaveServerGroup.layer]));
