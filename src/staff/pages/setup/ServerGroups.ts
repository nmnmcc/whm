/** How full the servers of each group are, and how the group chooses the one for a new service, which staff can switch. */
import { Array, Option, pipe, Record, Schema, String } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Meter } from "#components/Control";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { type Filling, ServerGroup, ServerView } from "#domain/Servers";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

export class ListServerGroups extends UiHttpApi.QueryService<ListServerGroups>()("staff/ListServerGroups", {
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

/** From this share on it is nearly full, and somebody has to think of another server. */
const nearlyFull = 0.8;

export const ServerGroups = Html.component({
  name: "ServerGroups",
  props: Schema.Struct({ servers: Schema.Array(ServerView), groups: Schema.Array(ServerGroup) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { groups, servers } = h.props;
      const { format } = words;
      const { health } = texts.health;
      const own = texts.setup.servers;
      const size = (megabytes: number) => format.fileSize(megabytes * 2 ** 20);
      const meter = (label: string, value: number, most: number, written: (count: number) => string) =>
        Meter(h, {
          label,
          end: own.ofAll(written(value), written(most)),
          value,
          most,
          isBad: value >= most * nearlyFull,
        });
      const metersOf = ({ accounts, id, maxAccounts, name, vitals }: ServerView) => {
        const storage = vitals?.storage ?? null;
        return [
          h.div
            .key(`${id} services`)
            .children(
              maxAccounts === null
                ? h.div
                    .class("row-apart")
                    .children(h.span(health.at(name, texts.titles.Services)), h.span(format.number(accounts)))
                : meter(health.at(name, texts.titles.Services), accounts, maxAccounts, format.number),
            ),
          ...(storage === null
            ? []
            : [
                h.div
                  .key(`${id} storage`)
                  .children(meter(health.at(name, own.storage), storage.used, storage.size, size)),
              ]),
        ];
      };
      const parts = pipe(
        Array.groupBy(servers, ({ groupName }) => groupName),
        Record.toEntries,
        // Those without a group come last, wherever an empty name would stand.
        Array.sortWith(
          ([name]) => !String.isNonEmpty(name),
          (one, other) => (one === other ? 0 : one ? 1 : -1),
        ),
      );
      return h.div.class("columns columns-l").children(
        ...Array.map(parts, ([name, members]) => {
          const group = Array.findFirst(groups, (one) => one.name === name);
          return h.div.key(name).children(
            Part(
              h,
              {
                title: name === "" ? own.noGroup : name,
                more: Option.getOrNull(
                  Option.map(group, ({ filling }) =>
                    FillButton(h, {
                      key: name,
                      props: {
                        subject: { name, filling: otherThan[filling] },
                        label: own.fillAs[otherThan[filling]],
                        success: own.filled,
                        look: "text",
                      },
                    }),
                  ),
                ),
              },
              Option.getOrNull(
                Option.map(group, ({ filling }) =>
                  h.p.class("faint small").children(`${own.filling}: ${own.fillings[filling]}`),
                ),
              ),
              ...Array.flatMap(members, metersOf),
            ),
          );
        }),
      );
    },
  })
  .pipe(Component.provide(SaveServerGroup.layer));
