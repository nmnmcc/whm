/** Work that wsctl gave up, and the daily work, which staff can order at any time. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { FailureId } from "#domain/Ids";
import { Trouble } from "#domain/Job";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "logs";

class ListFailures extends UiHttpApi.QueryService<ListFailures>()("staff/ListFailures", {
  ...queries,
  group,
  endpoint: "failures",
}) {}
class RetryFailure extends UiHttpApi.CommandService<RetryFailure>()("staff/RetryFailure", {
  ...commands,
  group,
  endpoint: "retry",
}) {}
class DismissFailure extends UiHttpApi.CommandService<DismissFailure>()("staff/DismissFailure", {
  ...commands,
  group,
  endpoint: "dismiss",
}) {}
class OrderDaily extends UiHttpApi.CommandService<OrderDaily>()("staff/OrderDaily", {
  ...commands,
  group,
  endpoint: "orderDaily",
}) {}

const RetryButton = Action.make("RetryButton", FailureId, {
  command: RetryFailure,
  needs: "settings.change",
  args: (id) => ({ params: { id } }),
});
const DismissButton = Action.make("DismissButton", FailureId, {
  command: DismissFailure,
  needs: "settings.change",
  args: (id) => ({ params: { id } }),
});
const DailyButton = Action.make("DailyButton", Schema.Null, {
  command: OrderDaily,
  needs: "settings.change",
  args: () => ({}),
});

export const Failures = Html.component({
  name: "Failures",
  props: Schema.Struct({ route: StaffRoute.subset(["Failures"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { failures: { query: ListFailures, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, rule: rules, vocabulary } = words.messages;
      const { daily, failures: own, when } = texts.logs;
      const mayChange = visit.may("settings.change");

      const troubleOf = Trouble.match({
        Rule: ({ detail, rule }) =>
          h.div(rules[rule], detail !== null && h.div.class("written small").children(detail)),
        Elsewhere: ({ detail }) => h.div.class("written").children(detail),
        Fault: ({ detail }) => h.details(h.summary(own.fault), h.pre.class("small").children(detail)),
      });

      return Page(h, {
        props: { title: texts.titles.Failures },
        view: (page) =>
          h.section.class("stack-l stack").children(
            h.div.class("stack").children(
              page.title(h.h1),
              h.p(own.intro),
              Loaded(h, words, h.queries.failures, (failures) =>
                h.div.class("stack").children(
                  Table(h, words, {
                    rows: failures.entries,
                    key: ({ id }) => id,
                    empty: own.none,
                    columns: [
                      {
                        name: own.task,
                        cell: ({ subject, task }) =>
                          h.div(vocabulary.task[task], h.div.class("faint small").children(subject)),
                      },
                      { name: own.trouble, cell: ({ trouble }) => troubleOf(trouble) },
                      { name: when, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                      {
                        name: null,
                        cell: ({ id }) =>
                          mayChange &&
                          h.div.class("row").children(
                            RetryButton(h, { key: id, props: { subject: id, label: common.retry, look: "plain" } }),
                            DismissButton(h, {
                              key: id,
                              props: {
                                subject: id,
                                label: own.dismiss,
                                look: "plain",
                                doubt: { question: own.question, consequence: own.consequence },
                              },
                            }),
                          ),
                      },
                    ],
                  }),
                  Pager(h, words, h.props.route.search.before, nextOf(failures), (search) =>
                    StaffRoute.Failures.href({ search }),
                  ),
                ),
              ),
            ),
            mayChange &&
              h.section
                .class("stack")
                .children(
                  h.h2(daily.title),
                  h.p(daily.about),
                  DailyButton(h, { props: { subject: null, label: daily.order, success: daily.ordered } }),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListFailures.layer, RetryFailure.layer, DismissFailure.layer, OrderDaily.layer]));
