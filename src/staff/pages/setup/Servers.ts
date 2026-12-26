import { Array, Number, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { inDefault } from "#domain/OwnAmount";
import type { ServerView } from "#domain/Servers";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ServerState, silentAt } from "./ServerForm.ts";
import { ListServerGroups, ServerGroups } from "./ServerGroups.ts";

class ListServers extends UiHttpApi.QueryService<ListServers>()("staff/ListServers", {
  ...queries,
  group: "setup",
  endpoint: "servers",
}) {}

/** How many services a server has in each state, or all servers together. */
interface Counts {
  readonly id: string;
  readonly name: string;
  readonly isTotal: boolean;
  readonly running: number;
  readonly suspended: number;
  readonly pending: number;
  readonly all: number;
}

const countsOf = ({ accounts, id, name, pending, suspended }: ServerView): Counts => ({
  id,
  name,
  isTotal: false,
  running: accounts - pending - suspended,
  suspended,
  pending,
  all: accounts,
});

/** The servers, and below them what they come to. One server is its own total. */
const tally = (total: string, servers: ReadonlyArray<ServerView>): ReadonlyArray<Counts> => {
  const each = Array.map(servers, countsOf);
  if (each.length < 2) return each;
  const sum = (key: "all" | "pending" | "running" | "suspended") => Number.sumAll(Array.map(each, Struct.get(key)));
  return [
    ...each,
    {
      id: "total",
      name: total,
      isTotal: true,
      running: sum("running"),
      suspended: sum("suspended"),
      pending: sum("pending"),
      all: sum("all"),
    },
  ];
};

export const Servers = Html.component({
  name: "Servers",
  props: Schema.Struct({ route: StaffRoute.subset(["Servers"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    servers: { query: ListServers, args: () => ({}) },
    groups: { query: ListServerGroups, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.servers;
      const { format, messages } = words;
      const { number } = format;
      const { serverPart, serviceStatus } = messages.vocabulary;
      const add = { label: titles.NewServer, href: StaffRoute.NewServer.href() };
      const [currency] = visit.site.currencies;
      const counted = (countOf: (counts: Counts) => number) => (counts: Counts) =>
        counts.isTotal ? h.strong(number(countOf(counts))) : number(countOf(counts));
      const nameOf = ({ id, name }: ServerView) =>
        h.a.attr("href", StaffRoute.Server.href({ params: { id } })).children(name);
      return Page(h, {
        props: { title: titles.Servers },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add),
            Loaded(
              h,
              words,
              AsyncResult.all({ servers: h.queries.servers, groups: h.queries.groups }),
              ({ groups, servers }) =>
                h.div.class("stack stack-l").children(
                  Table(h, words, {
                    rows: servers,
                    key: ({ id }) => id,
                    empty: { text: own.empty, add },
                    columns: [
                      {
                        name: setup.name,
                        cell: (server) =>
                          h.div.children(
                            h.div.children(nameOf(server)),
                            h.div.class("faint small").children(server.hostname),
                          ),
                      },
                      { name: own.panel, cell: ({ module }) => moduleName(module, words.naming) },
                      { name: own.group, cell: ({ groupName }) => groupName },
                      { name: own.location, cell: ({ location }) => location },
                      {
                        name: setup.state,
                        isShort: true,
                        cell: (server) =>
                          h.div.children(
                            ServerState(h, texts, server),
                            h.div
                              .class("faint small")
                              .children(format.list(Array.map(silentAt(server), ({ check }) => serverPart[check]))),
                          ),
                      },
                      { name: own.load, isNumber: true, cell: ({ vitals }) => vitals && number(vitals.load) },
                      {
                        name: titles.Services,
                        isNumber: true,
                        cell: ({ accounts, maxAccounts }) =>
                          maxAccounts === null ? number(accounts) : own.ofAll(number(accounts), number(maxAccounts)),
                      },
                      {
                        name: texts.comparison.differences,
                        isNumber: true,
                        cell: ({ comparison, id }) =>
                          comparison &&
                          (comparison.differences > 0 && visit.sees("ServerAccounts")
                            ? h.a
                                .attr("href", StaffRoute.ServerAccounts.href({ params: { id } }))
                                .children(number(comparison.differences))
                            : number(comparison.differences)),
                      },
                      {
                        name: own.monthlyCost,
                        isNumber: true,
                        cell: ({ monthlyCost }) =>
                          monthlyCost === null || currency === undefined
                            ? "–"
                            : format.money({ amount: inDefault(monthlyCost), currency }),
                      },
                    ],
                  }),
                  ...(Array.isReadonlyArrayNonEmpty(servers)
                    ? [
                        ServerGroups(h, { key: "groups", props: { servers, groups } }),
                        Part(
                          h,
                          { title: titles.Services },
                          Table(h, words, {
                            rows: tally(messages.common.total, servers),
                            key: ({ id }) => id,
                            empty: { add: null },
                            columns: [
                              { name: titles.Server, cell: ({ isTotal, name }) => (isTotal ? h.strong(name) : name) },
                              { name: serviceStatus.active, isNumber: true, cell: counted(({ running }) => running) },
                              {
                                name: serviceStatus.suspended,
                                isNumber: true,
                                cell: counted(({ suspended }) => suspended),
                              },
                              { name: serviceStatus.pending, isNumber: true, cell: counted(({ pending }) => pending) },
                              { name: messages.common.total, isNumber: true, cell: counted(({ all }) => all) },
                            ],
                          }),
                        ),
                      ]
                    : []),
                ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListServers.layer, ListServerGroups.layer]));
