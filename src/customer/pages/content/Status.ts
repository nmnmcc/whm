/** Whether everything works, what does not, and what is planned. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Router, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager, Status as State } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import type { IssuePhase, NetworkIssueView, NetworkServer } from "#domain/Content";
import { addressIn } from "#domain/Site";
import { ServerCheck } from "#domain/Vocabulary";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Feed } from "./Feed.ts";
import { IssueEntry } from "./IssueEntry.ts";

/** Whoever waits for the end of an outage leaves the page open. */
const often = "1 minute";

class WatchIssues extends UiHttpApi.QueryService<WatchIssues>()("customer/WatchIssues", {
  ...queries,
  group: "content",
  endpoint: "networkIssues",
  refetchInterval: often,
}) {}
class WatchServers extends UiHttpApi.QueryService<WatchServers>()("customer/WatchServers", {
  ...queries,
  group: "content",
  endpoint: "networkServers",
  refetchInterval: often,
}) {}

export const Status = Html.component({
  name: "Status",
  props: Schema.Struct({ route: CustomerRoute.subset(["Status"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    issues: {
      query: WatchIssues,
      args: ({ props: { route }, reads: { words } }) => ({ query: { ...route.search, language: words.language } }),
    },
    servers: { query: WatchServers, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    // A notice leads to an issue on this page, which can only be scrolled to once it is there.
    subscriptions: ({ queries: { issues } }) => [AsyncResult.isInitial(issues) && Router.unsettled],
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { instant, number } = words.format;
      const { vocabulary } = words.messages;
      const { status: own } = texts.content;
      const { before } = h.props.route.search;
      const servers = Option.getOrElse(AsyncResult.value(h.queries.servers), Array.empty);
      const isAllAnswering = Array.every(servers, ({ answers }) =>
        Array.every(answers, ({ isAnswering }) => isAnswering),
      );
      const asked = Array.filter(ServerCheck.literals, (check) =>
        Array.some(servers, ({ answers }) => Array.some(answers, (answer) => answer.check === check)),
      );

      return LoadedPage(h, words, h.queries.issues, (issues) => {
        const inPhase = (wanted: IssuePhase) => Array.filter(issues.entries, ({ phase }) => phase === wanted);
        const listed = (heading: string, entries: ReadonlyArray<NetworkIssueView>) =>
          Array.isReadonlyArrayNonEmpty(entries) &&
          h.section
            // The servers come later and stand before some of them. What has the focus stays as it is.
            .key(heading)
            .class("stack")
            .children(h.h2(heading), ...Array.map(entries, (issue) => IssueEntry(h, h.reads, issue)));
        const current = inPhase("current");
        return Page(h, {
          props: { title: texts.titles.Status },
          view: (page) =>
            h.section.class("stack stack-l").children(
              page.title(h.h1),
              before === undefined &&
                Array.isReadonlyArrayEmpty(current) &&
                isAllAnswering &&
                h.p.class("notice notice-good").children(own.calm),
              listed(own.current, current),
              // What comes first stands first.
              listed(own.planned, Array.reverse(inPhase("planned"))),
              before === undefined &&
                Array.isReadonlyArrayNonEmpty(servers) &&
                h.section.class("stack").children(
                  h.h2(own.servers),
                  Table(h, words, {
                    rows: servers,
                    key: ({ id }) => id,
                    empty: { add: null },
                    columns: [
                      { name: own.server, cell: ({ name }) => name },
                      ...Array.map(asked, (check) => ({
                        name: vocabulary.serverCheck[check],
                        cell: ({ answers }: NetworkServer) =>
                          h.div.children(
                            ...Array.map(
                              Array.filter(answers, (answer) => answer.check === check),
                              ({ isAnswering, since }) =>
                                isAnswering
                                  ? State(h, "good", own.answers)
                                  : h.div(
                                      State(h, "bad", own.silent),
                                      h.div.class("small faint").children(own.since(instant(since))),
                                    ),
                            ),
                          ),
                      })),
                      ...(Array.some(servers, ({ vitals }) => vitals !== null)
                        ? [
                            {
                              name: own.load,
                              isNumber: true,
                              cell: ({ vitals }: NetworkServer) => vitals !== null && number(vitals.load),
                            },
                            {
                              name: own.running,
                              cell: ({ vitals }: NetworkServer) =>
                                vitals !== null && Moment(h, words, vitals.startedAt),
                            },
                          ]
                        : []),
                    ],
                  }),
                ),
              listed(own.past, inPhase("over")),
              Pager(h, words, before, nextOf(issues), (search) => CustomerRoute.Status.href({ search })),
              // Programs that read feeds are signed in nowhere.
              visit.site.networkReaders === "everyone" &&
                h.p(
                  Feed(h, {
                    props: {
                      href: addressIn(
                        visit.site,
                        addresses.content.networkFeed({ query: { language: words.language } }),
                      ),
                      label: own.feed,
                    },
                  }),
                ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([WatchIssues.layer, WatchServers.layer]));
