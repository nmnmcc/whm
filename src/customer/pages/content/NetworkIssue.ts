/** An outage or planned work: how it stands, what was told of it, and what was learned. */
import { Array, DateTime, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Lines } from "#components/Lines";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign, Prose } from "#components/Prose";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Day, Moment, Status as State } from "#components/Show";
import { IssueBadge } from "#components/Status";
import { Rows } from "#components/Table";
import { Course, type Step } from "#components/Timeline";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import type { IssueUpdate, NetworkIssuePage } from "#domain/NetworkIssues";
import { ServerPart } from "#domain/Vocabulary";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { FollowIssue } from "./FollowIssue.ts";
import { MaintenanceLink, OwnServices } from "./Issues.ts";

class WatchIssue extends UiHttpApi.QueryService<WatchIssue>()("customer/WatchIssue", {
  ...queries,
  group: "content",
  endpoint: "networkIssue",
  // Whoever waits for the end of an outage leaves the page open.
  refetchInterval: "1 minute",
}) {}

type StatusTexts = CustomerTexts["content"]["status"];

/** The updates that said something new of how it stands, the first of them first. */
const turnsOf = (updates: ReadonlyArray<IssueUpdate>) => {
  const inOrder = Array.reverse(updates);
  return Array.filter(inOrder, ({ status }, index) => status !== inOrder[index - 1]?.status);
};

/** How it went and what is ahead. Its end is known by its day and not by when somebody told of it. */
const stepsOf = (
  own: StatusTexts,
  { format, messages: { vocabulary } }: Wording,
  { endsAt, kind, phase, startsAt, summary, updates }: NetworkIssuePage,
  now: DateTime.Utc,
): ReadonlyArray<Step> => {
  const isOver = phase === "over";
  const end = isOver ? (kind === "maintenance" ? own.end : vocabulary.issueStatus.resolved) : own.expected;
  const events = Array.sortWith(
    [
      { name: own.begin, at: startsAt },
      ...pipe(
        turnsOf(updates),
        Array.filter(({ status }) => status !== "resolved"),
        Array.map(({ postedAt, status }) => ({ name: vocabulary.issueStatus[status], at: postedAt })),
      ),
      ...(endsAt === null ? [] : [{ name: end, at: endsAt }]),
      ...(summary === null ? [] : [{ name: own.summary, at: summary.publishedAt }]),
    ],
    ({ at }) => at,
    DateTime.Order,
  );
  const behind = Array.filter(events, ({ at }) => DateTime.isLessThanOrEqualTo(at, now)).length;
  const firstDay = format.dayOf(startsAt);
  return Array.map(events, ({ at, name }, index) => {
    const day = format.dayOf(at);
    return {
      when: index >= behind ? "next" : !isOver && index === behind - 1 ? "now" : "past",
      name,
      at: DateTime.formatIso(at),
      // The day of the begin stands above.
      time: day === firstDay ? format.time(at) : format.day(day),
    };
  });
};

/** What of the server is affected, and how the rest of it is, as far as that is known. */
const partsOf = <M>(
  h: Html.H<M>,
  own: StatusTexts,
  { format, messages: { vocabulary } }: Wording,
  { answers, endsAt, kind, parts, phase, startsAt }: NetworkIssuePage,
) => {
  const affected =
    kind !== "outage" || phase === "planned"
      ? State(h, "warn", own.affected)
      : phase === "current"
        ? State(h, "bad", own.silent)
        : State(
            h,
            "bad",
            endsAt === null ? own.affected : own.silentFor(format.duration(DateTime.distance(startsAt, endsAt))),
          );
  return Array.flatMap(ServerPart.literals, (part) => {
    const line = { key: part, name: vocabulary.serverPart[part] };
    if (Array.contains(parts, part)) return [{ ...line, end: affected }];
    const known = Array.filter(answers, ({ check }) => check === part);
    return Array.map(known, ({ isAnswering }) => ({
      ...line,
      end:
        phase === "current"
          ? State(h, isAnswering ? "good" : "bad", isAnswering ? own.answers : own.silent)
          : State(h, "good", own.unaffected),
    }));
  });
};

export const NetworkIssue = Html.component({
  name: "NetworkIssue",
  props: Schema.Struct({ route: CustomerRoute.subset(["NetworkIssue"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    issue: {
      query: WatchIssue,
      args: ({ props: { route }, reads: { words } }) => ({ params: route.params, query: { language: words.language } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { status: own } = texts.content;
      return LoadedPage(h, words, h.queries.issue, (issue) => {
        const { endsAt, id, kind, nextAt, phase, server, services, startsAt, status, summary, title, updates } = issue;
        const isOver = phase === "over";
        const now = AsyncResult.isSuccess(h.queries.issue)
          ? DateTime.makeUnsafe(h.queries.issue.timestamp)
          : words.openedAt;
        const parts = partsOf(h, own, words, issue);
        return Page(h, {
          props: { title: title.text },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1.attr("lang", foreign(words, title))),
                state: IssueBadge(h, words, status),
                actions: [
                  !isOver &&
                    visit.session !== null &&
                    mayAccess(visit.session, "owner") &&
                    FollowIssue(h, { props: { id } }),
                  kind === "maintenance" && !isOver && MaintenanceLink(h, words, visit, id),
                ],
              }),
              Figures(h, [
                [own.kind, messages.vocabulary.issueKind[kind]],
                [own.server, server],
                [own.begin, Moment(h, words, startsAt)],
                [isOver ? own.end : own.expected, endsAt === null ? null : Moment(h, words, endsAt)],
                [own.duration, isOver && endsAt !== null ? format.duration(DateTime.distance(startsAt, endsAt)) : null],
                [own.next, nextAt === null ? null : Moment(h, words, nextAt)],
                [own.services, visit.session === null ? null : OwnServices(h, words, services)],
              ]),
              Course(h, stepsOf(own, words, issue, now)),
              Beside(
                h,
                [
                  summary !== null &&
                    Array.isReadonlyArrayNonEmpty(summary.measures) &&
                    Part(
                      h,
                      { title: own.measures },
                      Rows(h, words, {
                        rows: summary.measures,
                        key: ({ day, name }) => `${day} ${name.text}`,
                        columns: [
                          {
                            name: own.measure,
                            cell: ({ name }) => h.span.attr("lang", foreign(words, name)).children(name.text),
                          },
                          { name: own.day, cell: ({ day }) => Day(h, words, day) },
                          {
                            name: own.state,
                            cell: ({ isDone }) => State(h, isDone ? "good" : "quiet", isDone ? own.done : own.open),
                          },
                        ],
                      }),
                    ),
                  Array.isReadonlyArrayNonEmpty(parts) && Part(h, { title: own.parts }, Lines(h, null, parts)),
                ],
                summary !== null &&
                  Part(
                    h,
                    {
                      title: own.summary,
                      more: h.span
                        .class("small faint")
                        .children(
                          Array.join(
                            [
                              format.day(format.dayOf(summary.publishedAt)),
                              ...(summary.author === null ? [] : [summary.author]),
                            ],
                            " · ",
                          ),
                        ),
                    },
                    h.div
                      .class("reading")
                      .attr("lang", foreign(words, summary.body))
                      .children(Prose(h, summary.body.text)),
                  ),
                Part(
                  h,
                  { title: own.updates },
                  h.ol
                    .class("updates")
                    .children(
                      ...Array.map(updates, ({ body, id: key, postedAt, status: told }) =>
                        h.li
                          .key(key)
                          .children(
                            Moment(h, words, postedAt),
                            h.h3(messages.vocabulary.issueStatus[told]),
                            h.div.attr("lang", foreign(words, body)).children(Prose(h, body.text)),
                          ),
                      ),
                    ),
                ),
              ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(WatchIssue.layer));
