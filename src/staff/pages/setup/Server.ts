import { LinkButton } from "@nmnmcc/material/Button";
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";
import { panels } from "#domain/Modules";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Connection } from "./Connection.ts";
import { EditForm, EditServer, filled, ServerInputs, ServerState } from "./ServerForm.ts";

class GetServer extends UiHttpApi.QueryService<GetServer>()("staff/GetServer", {
  ...queries,
  group: "setup",
  endpoint: "server",
}) {}
class RemoveServer extends UiHttpApi.CommandService<RemoveServer>()("staff/RemoveServer", {
  ...commands,
  group: "setup",
  endpoint: "removeServer",
}) {}

const Menu = More.make("Menu", ServerId, {
  remove: More.doing({ command: RemoveServer, args: (id: ServerId) => ({ params: { id } }) }),
});

const { Servers: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Removed: {} });

export const Server = Html.component({
  name: "Server",
  props: Schema.Struct({ route: StaffRoute.subset(["Server"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { server: { query: GetServer, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, setup } = texts;
      const own = setup.servers;
      const { number } = words.format;
      return LoadedPage(h, words, h.queries.server, (server) => {
        const { accounts, hostname, id, maxAccounts, module, name } = server;
        const used =
          maxAccounts === null
            ? own.used(words.format.count(accounts))
            : own.usedOf(number(accounts), words.format.count(maxAccounts));
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: ServerState(h, texts, server),
                about: h.span(
                  `${panels[module].label} · ${hostname} · `,
                  visit.sees("Services")
                    ? h.a.attr("href", StaffRoute.Services.href({ search: { serverId: id } })).children(used)
                    : used,
                ),
                actions: [
                  panels[module].lists &&
                    visit.sees("ServerAccounts") &&
                    LinkButton(h, {
                      label: texts.comparison.open,
                      icon: "compare_arrows",
                      color: "tonal",
                      href: StaffRoute.ServerAccounts.href({ params: { id } }),
                    }),
                  Menu(h, {
                    props: {
                      subject: id,
                      entries: [
                        {
                          name: "remove",
                          label: words.messages.common.remove,
                          icon: "delete",
                          isBad: true,
                          doubt: { question: catalog.question(name), consequence: catalog.consequence },
                        },
                      ],
                    },
                    onEmit: { Done: () => Message.Removed() },
                  }),
                ],
              }),
              Connection(h, { key: id, props: { id, hostname } }),
              EditForm(h, {
                props: { subject: id, initial: filled(server) },
                view: (form) => ServerInputs(h, words, texts, form, false),
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetServer.layer, RemoveServer.layer, EditServer.layer]));
