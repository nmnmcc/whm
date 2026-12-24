/** All work that wsctl has given up, the latest first. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { FailureId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { RetryButton } from "./Retry.ts";
import { objectName, TroubleText } from "./TroubleText.ts";

const group = "logs";

class ListFailures extends UiHttpApi.QueryService<ListFailures>()("staff/ListFailures", {
  ...queries,
  group,
  endpoint: "failures",
}) {}
class RetryAllFailures extends UiHttpApi.CommandService<RetryAllFailures>()("staff/RetryAllFailures", {
  ...commands,
  group,
  endpoint: "retryAll",
}) {}

const RetryAllButton = Action.make("RetryAllButton", Schema.Null, {
  command: RetryAllFailures,
  needs: "settings.change",
  args: () => ({ payload: {} }),
});

export const FailedWork = Html.component({
  name: "FailedWork",
  props: Schema.Struct({ before: Schema.optionalKey(FailureId) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    failures: {
      query: ListFailures,
      args: ({ props: { before } }) => ({ query: before === undefined ? {} : { before } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { logs, sales, titles } = texts;
      const { daily, failures: own } = logs;
      const { before } = h.props;
      return Loaded(h, words, h.queries.failures, (failures) =>
        Part(
          h,
          {
            title: titles.Failure,
            more:
              failures.entries.length > 1 &&
              visit.may("settings.change") &&
              RetryAllButton(h, {
                props: { subject: null, label: own.retryAll, look: "text", success: own.retriedAll },
              }),
          },
          Table(h, words, {
            rows: failures.entries,
            key: ({ id }) => id,
            empty: { text: own.none, add: null },
            columns: [
              {
                name: daily.what,
                cell: ({ id, task }) =>
                  h.a
                    .attr("href", StaffRoute.Failure.href({ params: { id } }))
                    .children(words.messages.vocabulary.task[task]),
              },
              { name: daily.subject, cell: (work) => objectName(texts, work) },
              { name: daily.trouble, cell: ({ task, trouble }) => TroubleText(h, { texts, words }, trouble, task) },
              { name: sales.service.failed.attempts, isNumber: true, cell: ({ tries }) => words.format.number(tries) },
              { name: sales.service.failed.last, cell: ({ createdAt }) => Moment(h, words, createdAt) },
              {
                name: null,
                isShort: true,
                cell: ({ id }) =>
                  RetryButton(h, {
                    key: id,
                    props: {
                      subject: id,
                      label: words.messages.common.retry,
                      look: "text",
                      success: own.retried,
                    },
                  }),
              },
            ],
          }),
          Pager(h, words, before, nextOf(failures), (search) => StaffRoute.Health.href({ search })),
        ),
      );
    },
  })
  .pipe(Component.provide([ListFailures.layer, RetryAllFailures.layer]));
