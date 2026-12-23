/** The newest of what has pages of its own, with the way there. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Badge, Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";

import { outside, queries } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { icons } from "../logs/Activities.ts";
import { activityText } from "../logs/ActivityText.ts";
import { Days, LogLine } from "../logs/Log.ts";
import { ListNotes } from "../planning/List.ts";
import { findingsIn } from "./Findings.ts";

class ListLatestActivities extends UiHttpApi.QueryService<ListLatestActivities>()("staff/ListLatestActivities", {
  ...queries,
  group: "logs",
  endpoint: "activities",
}) {}
class GetLatestRun extends UiHttpApi.QueryService<GetLatestRun>()("staff/GetLatestRun", {
  ...queries,
  group: "logs",
  endpoint: "dailyLatest",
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

const few = 4;

/** What colleagues have left on the board for the role of whoever looks, or for everyone. */
export const BoardNotes = Html.component({
  name: "BoardNotes",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { notes: { query: ListNotes, args: () => ({ query: { whose: "mine" as const } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { customers, overview: own, planning } = texts;
      return Loaded(h, words, h.queries.notes, (notes) =>
        h.div
          .class("stack")
          .children(
            Array.isReadonlyArrayEmpty(notes)
              ? h.p(planning.board.none)
              : h.ul
                  .class("brief")
                  .children(
                    ...Array.map(Array.take(notes, few), ({ author, changedAt, hue, id, text, title }) =>
                      h.li
                        .key(id)
                        .children(
                          h.div(
                            h.div
                              .class("row")
                              .children(
                                h.h3(title),
                                hue !== null && GroupTag(h, { hue, name: customers.groups.hues[hue] }),
                              ),
                            text !== "" && h.p.class("lines").children(text),
                            h.p
                              .class("faint small")
                              .children(
                                author !== null && [planning.board.by(author), " · "],
                                Moment(h, words, changedAt),
                              ),
                          ),
                        ),
                    ),
                  ),
            h.p(h.a.attr("href", StaffRoute.Board.href()).children(own.wholeBoard)),
          ),
      );
    },
  })
  .pipe(Component.provide(ListNotes.layer));

/** The last time that all of the daily work was done, task by task. */
export const Automation = Html.component({
  name: "Automation",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { latest: { query: GetLatestRun, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { daily: own } = texts.logs;
      return Loaded(h, words, h.queries.latest, (latest) => {
        if (latest === null) return h.p(own.none);
        const { day, endedAt, id, progress } = latest.run;
        const isOver = progress === "over";
        // What there was nothing to do for is only in the way of the rest.
        const tasks = Array.filter(latest.counts, ({ done, failed }) => done + failed > 0);
        return h.div.class("stack").children(
          Facts(h, [
            [own.day, h.a.attr("href", StaffRoute.DailyWork.href({ search: { open: id } })).children(format.day(day))],
            [own.ended, isOver ? endedAt && Moment(h, words, endedAt) : Badge(h, "quiet", own.progress[progress])],
          ]),
          Array.isReadonlyArrayEmpty(tasks)
            ? h.p(isOver ? own.nothing : own.nothingYet)
            : h.ul
                .class("brief")
                .children(
                  ...Array.map(tasks, ({ done, failed, task }) =>
                    h.li
                      .key(task)
                      .children(
                        h.a
                          .attr("href", StaffRoute.DailyWork.href({ search: { open: id, task } }))
                          .children(words.messages.vocabulary.dailyTask[task]),
                        h.div
                          .class("counts")
                          .children(
                            done > 0 && h.span(own.doneCount(format.count(done))),
                            failed > 0 && Badge(h, "bad", own.failedCount(format.count(failed))),
                          ),
                      ),
                  ),
                ),
        );
      });
    },
  })
  .pipe(Component.provide(GetLatestRun.layer));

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
