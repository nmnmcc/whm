import { LinearProgress } from "@nmnmcc/material/Progress";
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Empty } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { panels } from "#domain/Modules";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AnswerBadge, ServerState } from "./ServerForm.ts";
import { ServerGroups } from "./ServerGroups.ts";

class ListServers extends UiHttpApi.QueryService<ListServers>()("staff/ListServers", {
  ...queries,
  group: "setup",
  endpoint: "servers",
}) {}

export const Servers = Html.component({
  name: "Servers",
  props: Schema.Struct({ route: StaffRoute.subset(["Servers"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { servers: { query: ListServers, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.servers;
      const { number } = words.format;
      return Page(h, {
        props: { title: titles.Servers },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), { label: titles.NewServer, href: StaffRoute.NewServer.href() }),
            Loaded(h, words, h.queries.servers, (servers) =>
              Array.isReadonlyArrayEmpty(servers)
                ? Empty(h, {
                    icon: "dns",
                    text: own.empty,
                    add: { label: titles.NewServer, href: StaffRoute.NewServer.href() },
                  })
                : Table(h, words, {
                    rows: servers,
                    key: ({ id }) => id,
                    columns: [
                      {
                        name: setup.name,
                        cell: ({ id, name }) =>
                          h.a.attr("href", StaffRoute.Server.href({ params: { id } })).children(name),
                      },
                      { name: own.hostname, cell: ({ hostname }) => hostname },
                      { name: own.panel, cell: ({ module }) => panels[module].label },
                      { name: own.group, cell: ({ groupName }) => groupName, needsName: true },
                      { name: own.location, cell: ({ location }) => location, needsName: true },
                      { name: setup.state, cell: (server) => ServerState(h, texts, server) },
                      {
                        name: own.network,
                        cell: ({ answers }) => {
                          const silent = Array.filter(answers, ({ isAnswering }) => !isAnswering);
                          return Array.isReadonlyArrayNonEmpty(silent)
                            ? h.div
                                .class("row")
                                .children(
                                  ...Array.map(silent, ({ check }) =>
                                    h.span
                                      .key(check)
                                      .children(Badge(h, "bad", words.messages.vocabulary.serverCheck[check])),
                                  ),
                                )
                            : h.div.children(
                                ...Array.map(Array.take(answers, 1), (answer) => AnswerBadge(h, texts, answer)),
                              );
                        },
                      },
                      {
                        name: titles.Services,
                        isNumber: true,
                        needsName: true,
                        cell: ({ accounts, id, maxAccounts }) =>
                          maxAccounts === null
                            ? number(accounts)
                            : h.div.class("load").children(
                                own.ofAll(number(accounts), number(maxAccounts)),
                                LinearProgress(h, {
                                  key: id,
                                  label: titles.Services,
                                  value: Math.min(accounts, maxAccounts),
                                  max: Math.max(1, maxAccounts),
                                  valueText: own.ofAll(number(accounts), number(maxAccounts)),
                                }),
                              ),
                      },
                    ],
                  }),
            ),
            ServerGroups(h, { key: "groups", props: {} }),
          ),
      });
    },
  })
  .pipe(Component.provide(ListServers.layer));
