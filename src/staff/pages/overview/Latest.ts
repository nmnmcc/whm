/** The newest of what has pages of its own, with the way there. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Badge, Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";

import { outside, queries } from "../../Client.ts";
import { DomainLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { icons } from "../logs/Activities.ts";
import { activityText } from "../logs/ActivityText.ts";
import { Days, LogLine } from "../logs/Log.ts";
import { ListTodos } from "../planning/List.ts";
import { findingsIn } from "./Findings.ts";

class ListLatestActivities extends UiHttpApi.QueryService<ListLatestActivities>()("staff/ListLatestActivities", {
  ...queries,
  group: "logs",
  endpoint: "activities",
}) {}
class ListLatestRuns extends UiHttpApi.QueryService<ListLatestRuns>()("staff/ListLatestRuns", {
  ...queries,
  group: "logs",
  endpoint: "dailyRuns",
}) {}
class ListServerUse extends UiHttpApi.QueryService<ListServerUse>()("staff/ListServerUse", {
  ...queries,
  group: "setup",
  endpoint: "servers",
}) {}

/** The same as the page about health has, but the first page does not wait until a mail server has answered. */
class GetWellbeing extends UiHttpApi.QueryService<GetWellbeing>()("staff/GetWellbeing", {
  ...outside,
  group: "overview",
  endpoint: "health",
}) {}

const few = 6;

export const OwnTodos = Html.component({
  name: "OwnTodos",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { todos: { query: ListTodos, args: () => ({ query: { whose: "mine" as const } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { todos: names } = texts.planning;
      const own = texts.overview;
      return Loaded(h, words, h.queries.todos, ({ entries }) =>
        h.div.class("stack").children(
          Table(h, words, {
            rows: Array.take(entries, few),
            key: ({ id }) => id,
            empty: { text: own.noTodos, add: null },
            columns: [
              {
                name: names.what,
                cell: ({ domain, id, title }) =>
                  h.div(
                    h.a.attr("href", StaffRoute.Todos.href({ search: { edit: id } })).children(title),
                    domain !== null && h.div.class("small").children(DomainLink(h, words, visit, domain)),
                  ),
              },
              {
                name: names.dueOn,
                cell: ({ dueOn }) =>
                  dueOn !== null &&
                  h.div(
                    words.format.day(dueOn),
                    dueOn < words.today && " ",
                    dueOn < words.today && Badge(h, "bad", names.late),
                  ),
              },
            ],
          }),
          h.p(h.a.attr("href", StaffRoute.Todos.href()).children(own.allTodos)),
        ),
      );
    },
  })
  .pipe(Component.provide(ListTodos.layer));

export const Automation = Html.component({
  name: "Automation",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { runs: { query: ListLatestRuns, args: () => ({ query: {} }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { daily: own } = texts.logs;
      // A task that somebody had done alone says nothing of the whole.
      return Loaded(h, words, h.queries.runs, ({ entries }) =>
        Option.match(
          Array.findFirst(entries, ({ tasks }) => tasks === null),
          {
            onNone: () => h.div(own.none),
            onSome: ({ day, done, endedAt, failed, id, progress }) =>
              h.div(
                Facts(h, [
                  [
                    own.day,
                    h.a.attr("href", StaffRoute.DailyWork.href({ search: { open: id } })).children(format.day(day)),
                  ],
                  [
                    own.ended,
                    progress === "over"
                      ? endedAt && Moment(h, words, endedAt)
                      : Badge(h, "quiet", own.progress[progress]),
                  ],
                  [own.done, format.number(done)],
                  [own.failed, failed > 0 ? Badge(h, "bad", format.number(failed)) : format.number(failed)],
                ]),
              ),
          },
        ),
      );
    },
  })
  .pipe(Component.provide(ListLatestRuns.layer));

export const Wellbeing = Html.component({
  name: "Wellbeing",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { health: { query: GetWellbeing, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { titles } = texts;
      const said = findingsIn(texts, words);
      return Loaded(h, words, h.queries.health, ({ findings }) =>
        h.div.class("stack").children(
          Array.isReadonlyArrayEmpty(findings)
            ? h.p(texts.health.health.well)
            : h.ul.class("stack").children(
                ...Array.map(findings, (finding, index) => {
                  const { place, text } = said(finding);
                  return h.li
                    .key(`${index}`)
                    .children(
                      text,
                      place !== null &&
                        visit.sees(place.tag) && [" ", h.a.attr("href", place.href).children(titles[place.tag])],
                    );
                }),
              ),
          h.p(h.a.attr("href", StaffRoute.Health.href()).children(texts.health.health.vitals)),
        ),
      );
    },
  })
  .pipe(Component.provide(GetWellbeing.layer));

export const Activity = Html.component({
  name: "Activity",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { activities: { query: ListLatestActivities, args: () => ({ query: {} }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { activities: own } = texts.logs;
      return Loaded(h, words, h.queries.activities, ({ entries }) =>
        h.div.class("stack").children(
          Array.match(Array.take(entries, few), {
            onEmpty: () => h.p(words.messages.common.nothing),
            onNonEmpty: (latest) =>
              Days(h, h.reads, latest, ({ activity, actor, createdAt, customer, id, name }) =>
                LogLine(h, words, {
                  id,
                  title: activityText({ texts, words }, activity),
                  about: [
                    name ?? words.messages.vocabulary.actorKind[actor],
                    customer === null || customer.name === name ? "" : own.about(customer.name),
                  ],
                  createdAt,
                  icon: icons[actor],
                  ...(customer === null || !visit.sees("Customer")
                    ? {}
                    : { href: StaffRoute.Customer.href({ params: { id: customer.id } }) }),
                }),
              ),
          }),
          h.p(h.a.attr("href", StaffRoute.Activities.href()).children(texts.overview.allActivity)),
        ),
      );
    },
  })
  .pipe(Component.provide(ListLatestActivities.layer));

/** How full the servers are. Whether they answer is said by what is not well. */
export const ServerUse = Html.component({
  name: "ServerUse",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { servers: { query: ListServerUse, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { number } = words.format;
      return Loaded(h, words, h.queries.servers, (servers) =>
        h.div(
          Table(h, words, {
            rows: servers,
            key: ({ id }) => id,
            empty: { text: texts.overview.noServers, add: null },
            columns: [
              {
                name: texts.setup.name,
                cell: ({ id, name }) => h.a.attr("href", StaffRoute.Server.href({ params: { id } })).children(name),
              },
              {
                name: texts.titles.Services,
                isNumber: true,
                needsName: true,
                cell: ({ accounts, maxAccounts }) =>
                  maxAccounts === null
                    ? number(accounts)
                    : texts.setup.servers.ofAll(number(accounts), number(maxAccounts)),
              },
            ],
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(ListServerUse.layer));
