/** Outages and planned work, and how the servers were in the last 90 days. */
import { Array, DateTime, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Availabilities } from "#components/Availabilities";
import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterSpan, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager, Status } from "#components/Show";
import { IssueBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { IssueStage, type NetworkIssueRecord } from "#domain/IssueRecords";
import { IssueKind } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListNetworkIssues extends UiHttpApi.QueryService<ListNetworkIssues>()("staff/ListNetworkIssues", {
  ...queries,
  group: "staffContent",
  endpoint: "networkIssues",
}) {}
class CountNetworkIssues extends UiHttpApi.QueryService<CountNetworkIssues>()("staff/CountNetworkIssues", {
  ...queries,
  group: "staffContent",
  endpoint: "networkIssueCounts",
}) {}
class ListDisturbedServers extends UiHttpApi.QueryService<ListDisturbedServers>()("staff/ListDisturbedServers", {
  ...queries,
  group: "staffContent",
  endpoint: "disturbedServers",
}) {}

export const NetworkIssues = Html.component({
  name: "NetworkIssues",
  props: Schema.Struct({ route: StaffRoute.subset(["NetworkIssues"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    issues: { query: ListNetworkIssues, args: ({ props }) => ({ query: props.route.search }) },
    counts: { query: CountNetworkIssues, args: () => ({}) },
    servers: { query: ListDisturbedServers, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages, translate } = words;
      const { common, vocabulary } = messages;
      const { announcements, networkIssues: own } = texts.content;
      const { setup, titles } = texts;
      const filter = h.props.route.search;
      const servers = Option.getOrElse(AsyncResult.value(h.queries.servers), Array.empty);
      const counts = AsyncResult.value(h.queries.counts);
      const add = { label: titles.NewNetworkIssue, href: StaffRoute.NewNetworkIssue.href() };

      const view = (stage: IssueStage | undefined, label: string) => ({
        label,
        count: Option.getOrUndefined(
          Option.map(counts, (all) =>
            format.number(stage === undefined ? all.current + all.planned + all.over + all.draft : all[stage]),
          ),
        ),
        isCurrent: filter.stage === stage,
        href: StaffRoute.NetworkIssues.href({
          search: { ...Struct.omit(filter, ["before", "stage"]), ...(stage === undefined ? {} : { stage }) },
        }),
      });

      /** How long it took, or will if it goes as expected. */
      const lasted = ({ endsAt, stage, startsAt }: NetworkIssueRecord) =>
        stage === "current"
          ? setup.servers.ongoing
          : endsAt === null
            ? "–"
            : format.duration(DateTime.distance(startsAt, endsAt));

      return Page(h, {
        props: { title: titles.NetworkIssues },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(h, page.title(h.h1), add),
            h.div.class("stack").children(
              Views(h, titles.NetworkIssues, [
                view(undefined, common.all),
                ...Array.map(IssueStage.literals, (stage) => view(stage, own.stages[stage])),
              ]),
              Filter(
                h,
                FilterText({ label: announcements.title, name: "search", value: filter.search }),
                FilterChoice({
                  label: own.kind,
                  name: "kind",
                  value: filter.kind,
                  options: Array.map(IssueKind.literals, (value) => ({ value, label: vocabulary.issueKind[value] })),
                }),
                servers.length > 1 &&
                  FilterChoice({
                    label: own.server,
                    name: "serverId",
                    value: filter.serverId,
                    options: Array.map(servers, ({ id, name }) => ({ value: id, label: name })),
                  }),
                FilterSpan({
                  label: own.startsAt,
                  from: { name: "from", value: filter.from },
                  until: { name: "until", value: filter.until },
                }),
              ),
              Loaded(h, words, h.queries.issues, (issues) =>
                h.div.class("stack").children(
                  Table(h, words, {
                    rows: issues.entries,
                    key: ({ id }) => id,
                    empty: { text: own.empty, add: null },
                    columns: [
                      {
                        name: announcements.title,
                        cell: ({ id, title }) =>
                          h.a.attr("href", StaffRoute.NetworkIssue.href({ params: { id } })).children(translate(title)),
                      },
                      { name: own.kind, isShort: true, cell: ({ kind }) => vocabulary.issueKind[kind] },
                      { name: own.server, cell: ({ server }) => server },
                      {
                        name: own.status,
                        isShort: true,
                        cell: ({ status }) =>
                          status === null ? Status(h, "quiet", own.draft) : IssueBadge(h, words, status),
                      },
                      { name: own.startsAt, cell: ({ startsAt }) => Moment(h, words, startsAt) },
                      { name: own.mailed, isNumber: true, cell: ({ mailed }) => format.number(mailed) },
                      { name: setup.servers.lasted, isNumber: true, cell: lasted },
                    ],
                  }),
                  Pager(h, words, filter.before, nextOf(issues), (search) =>
                    StaffRoute.NetworkIssues.href({ search: { ...filter, ...search } }),
                  ),
                ),
              ),
            ),
            Array.isReadonlyArrayNonEmpty(servers) && Availabilities(h, words, servers, words.openedAt),
          ),
      });
    },
  })
  .pipe(Component.provide([ListNetworkIssues.layer, CountNetworkIssues.layer, ListDisturbedServers.layer]));
