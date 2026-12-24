/** Whether everything works, what does not, what is planned, and how it was in the last days. */
import { Array, DateTime, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Close, Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Day, Moment, Pager, Status as State } from "#components/Show";
import { IssueBadge } from "#components/Status";
import { nextOf, Rows, Table } from "#components/Table";
import { Words } from "#components/Words";
import type { NetworkIssueView, NetworkServer } from "#domain/NetworkIssues";
import { addressIn } from "#domain/Site";
import { ServerCheck } from "#domain/Vocabulary";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Availabilities } from "./Availabilities.ts";
import { Feed } from "./Feed.ts";
import { Follow } from "./Follow.ts";
import { IssueLink, MaintenanceLink, OwnServices } from "./Issues.ts";

/** Whoever waits for the end of an outage leaves the page open. */
const often = "1 minute";

class WatchIssues extends UiHttpApi.QueryService<WatchIssues>()("customer/WatchIssues", {
  ...queries,
  group: "content",
  endpoint: "networkIssues",
  refetchInterval: often,
}) {}
class ListPastIssues extends UiHttpApi.QueryService<ListPastIssues>()("customer/ListPastIssues", {
  ...queries,
  group: "content",
  endpoint: "pastNetworkIssues",
  refetchInterval: often,
}) {}
class WatchServers extends UiHttpApi.QueryService<WatchServers>()("customer/WatchServers", {
  ...queries,
  group: "content",
  endpoint: "networkServers",
  refetchInterval: often,
}) {}

const Message = UiSchema.TaggedEnum({ Followed: {} });

export const Status = Html.component({
  name: "Status",
  props: Schema.Struct({ route: CustomerRoute.subset(["Status"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    issues: { query: WatchIssues, args: ({ reads: { words } }) => ({ query: { language: words.language } }) },
    past: {
      query: ListPastIssues,
      args: ({ props: { route }, reads: { words } }) => ({
        query: { ...Struct.pick(route.search, ["before"]), language: words.language },
      }),
    },
    servers: { query: WatchServers, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Followed: ($) => $.run(Close.make({ name: "do" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { vocabulary } = messages;
      const { status: own } = texts.content;
      const { before, do: doing } = h.props.route.search;
      const isFollowing = doing === "follow";
      const servers = Option.getOrElse(AsyncResult.value(h.queries.servers), Array.empty);
      const isAllAnswering = Array.every(servers, ({ answers }) =>
        Array.every(answers, ({ isAnswering }) => isAnswering),
      );
      const asked = Array.filter(ServerCheck.literals, (check) =>
        Array.some(servers, ({ answers }) => Array.some(answers, (answer) => answer.check === check)),
      );
      const isSignedIn = visit.session !== null;

      const name = { name: own.issue, cell: (issue: NetworkIssueView) => IssueLink(h, words, issue) };
      const kind = { name: own.kind, cell: (issue: NetworkIssueView) => vocabulary.issueKind[issue.kind] };
      const server = { name: own.server, cell: (issue: NetworkIssueView) => issue.server };
      const begin = { name: own.begin, cell: (issue: NetworkIssueView) => Moment(h, words, issue.startsAt) };
      const state = { name: own.state, cell: (issue: NetworkIssueView) => IssueBadge(h, words, issue.status) };
      const affected = isSignedIn
        ? [
            {
              name: own.services,
              cell: ({ services }: Pick<NetworkIssueView, "services">) => OwnServices(h, words, services),
            },
          ]
        : [];

      return LoadedPage(h, words, h.queries.issues, (issues) => {
        const current = Array.filter(issues, ({ phase }) => phase === "current");
        const outages = Array.filter(current, ({ kind: of }) => of !== "maintenance");
        const planned = Array.filter(issues, ({ phase }) => phase === "planned");
        const loadedAt = AsyncResult.isSuccess(h.queries.issues)
          ? DateTime.makeUnsafe(h.queries.issues.timestamp)
          : words.openedAt;
        return Page(h, {
          props: { title: texts.titles.Status },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: h.div
                  .class("row")
                  .children(
                    Array.isReadonlyArrayNonEmpty(outages)
                      ? State(h, "bad", own.troubles(format.count(outages.length)))
                      : Array.isReadonlyArrayNonEmpty(current)
                        ? State(h, "warn", vocabulary.issueKind.maintenance)
                        : isAllAnswering && State(h, "good", own.calm),
                    h.span.class("small faint").children(own.updated(format.instant(loadedAt))),
                  ),
                // Programs that read feeds are signed in nowhere.
                actions: [
                  LinkButton(h, {
                    href: CustomerRoute.Status.href({ search: { do: "follow" } }),
                    icon: "bell",
                    label: own.follow.title,
                  }),
                  visit.site.networkReaders === "everyone" &&
                    Feed(h, {
                      props: {
                        href: addressIn(
                          visit.site,
                          addresses.content.networkFeed({ query: { language: words.language } }),
                        ),
                        label: own.feed,
                      },
                    }),
                ],
              }),
              Array.isReadonlyArrayNonEmpty(current) &&
                Part(
                  h,
                  { title: own.current },
                  Rows(h, words, {
                    rows: current,
                    key: ({ id }) => id,
                    columns: [
                      name,
                      kind,
                      server,
                      begin,
                      { name: own.expected, cell: ({ endsAt }) => endsAt !== null && Moment(h, words, endsAt) },
                      state,
                    ],
                  }),
                ),
              Array.isReadonlyArrayNonEmpty(servers) &&
                Part(
                  h,
                  { title: own.servers },
                  Rows(h, words, {
                    rows: servers,
                    key: ({ id }) => id,
                    columns: [
                      { name: own.server, cell: (one: NetworkServer) => one.name },
                      ...affected,
                      ...Array.map(asked, (check) => ({
                        name: vocabulary.serverPart[check],
                        cell: ({ answers }: NetworkServer) =>
                          Option.match(
                            Array.findFirst(answers, (answer) => answer.check === check),
                            {
                              onNone: () => null,
                              onSome: ({ isAnswering, since }) =>
                                isAnswering
                                  ? State(h, "good", own.answers)
                                  : h.div(
                                      State(h, "bad", own.silent),
                                      h.div.class("small faint").children(own.since(format.instant(since))),
                                    ),
                            },
                          ),
                      })),
                      ...(Array.some(servers, ({ vitals }) => vitals !== null)
                        ? [
                            {
                              name: own.load,
                              isNumber: true,
                              cell: ({ vitals }: NetworkServer) => vitals !== null && format.number(vitals.load),
                            },
                            {
                              name: own.running,
                              isNumber: true,
                              cell: ({ vitals }: NetworkServer) =>
                                vitals !== null && Day(h, words, format.dayOf(vitals.startedAt)),
                            },
                          ]
                        : []),
                    ],
                  }),
                ),
              Array.isReadonlyArrayNonEmpty(servers) && Availabilities(h, words, texts.content, servers, loadedAt),
              Array.isReadonlyArrayNonEmpty(planned) &&
                Part(
                  h,
                  { title: own.planned },
                  Rows(h, words, {
                    rows: planned,
                    key: ({ id }) => id,
                    columns: [
                      name,
                      server,
                      begin,
                      { name: own.end, cell: ({ endsAt }) => endsAt !== null && Moment(h, words, endsAt) },
                      ...affected,
                      {
                        name: null,
                        cell: ({ id, kind: of }) => of === "maintenance" && MaintenanceLink(h, words, visit, id),
                      },
                    ],
                  }),
                ),
              Loaded(h, words, h.queries.past, (past) =>
                h.div.class("stack").children(
                  Part(
                    h,
                    { title: own.past },
                    Table(h, words, {
                      rows: past.entries,
                      key: ({ id }) => id,
                      empty: { add: null },
                      columns: [
                        name,
                        kind,
                        server,
                        begin,
                        {
                          name: own.duration,
                          cell: ({ endsAt, startsAt }) =>
                            endsAt !== null && format.duration(DateTime.distance(startsAt, endsAt)),
                        },
                        state,
                      ],
                    }),
                  ),
                  Pager(h, words, before, nextOf(past), (search) => CustomerRoute.Status.href({ search })),
                ),
              ),
              Front(h, {
                props: { title: isFollowing ? own.follow.title : null, name: "do" },
                slots: { form: isFollowing ? Follow(h, { onEmit: { Saved: () => Message.Followed() } }) : null },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([WatchIssues.layer, ListPastIssues.layer, WatchServers.layer, Close.layer]));
