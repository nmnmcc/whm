/** The command `work`: it does the daily work, or some of its tasks, or only tells what there is to do. */
import { Array, Console, Effect, Match } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import {
  type DailyDue,
  type DailyEntry,
  DailyForecast,
  type DailySubject,
  DailySummary,
  DailyTask,
  inOrder,
} from "#domain/DailyWork";
import { resolve } from "#domain/Translated";
import { catalogs } from "#localization/Catalogs";
import { texts } from "#localization/catalogs/en/staff/index";
import { troubleText } from "#localization/Refusals";
import * as Daily from "#server/Daily";
import * as DailyHistory from "#server/DailyHistory";
import { explained } from "#server/http/Elsewhere";
import { inquiry } from "#server/Operation";

import { answer, format, json, table } from "./Answering.ts";
import { codes, Ended } from "./Ending.ts";

const { daily: own } = texts.logs;

/** What something is done for, in the words by which staff find it again. */
const named = Match.typeTags<DailySubject>()({
  Customer: ({ customer }) => customer.name,
  Invoice: ({ customer, invoice }) => `${invoice.number ?? catalogs.en.document.invoice} (${customer.name})`,
  Order: ({ customer, order }) => `${order.number} (${customer.name})`,
  Service: ({ customer, service: { domain, product } }) =>
    `${Array.join([resolve(product, ["en"]), ...(domain === null ? [] : [domain])], ", ")} (${customer.name})`,
  Domain: ({ customer, name }) => `${name} (${customer.name})`,
});

const forecast = Effect.fnUntraced(function* (due: ReadonlyArray<DailyDue>) {
  const { count } = yield* format;
  const some = Array.filter(due, (one) => one.count > 0);
  if (!Array.isReadonlyArrayNonEmpty(some)) return own.dueNothing;
  return Array.join(
    Array.map(some, ({ count: all, subjects, task }) =>
      Array.join(
        [
          `${task}: ${own.tasks[task]} (${count(all).text})`,
          ...Array.map(subjects, (subject) => `  ${named(subject)}`),
          ...(subjects.length > 0 && subjects.length < all ? [`  ${own.dueFirst(count(subjects.length))}`] : []),
        ],
        "\n",
      ),
    ),
    "\n",
  );
});

const report = Effect.fnUntraced(function* ({ counts }: DailySummary, failed: ReadonlyArray<DailyEntry>) {
  const { count, duration } = yield* format;
  const lines = table(
    Array.map(counts, ({ done, failed: failures, task, took }) => [
      task,
      Array.join(
        [own.doneCount(count(done)), ...(failures > 0 ? [own.failedCount(count(failures))] : []), duration(took)],
        ", ",
      ),
    ]),
  );
  return Array.join(
    [
      lines,
      ...Array.map(
        failed,
        ({ subject, task, trouble }) =>
          `✗ ${task}: ${Array.join(
            [
              ...(subject === null ? [] : [named(subject)]),
              ...(trouble === null ? [] : [troubleText(trouble, catalogs.en)]),
            ],
            ": ",
          )}`,
      ),
    ],
    "\n",
  );
});

export const work = Command.make(
  "work",
  {
    tasks: Argument.Literals("task", DailyTask.literals).pipe(
      Argument.withDescription(
        `Which tasks to do. Without any, all of them are done: ${Array.join(DailyTask.literals, ", ")}`,
      ),
      Argument.variadic(),
    ),
    isDry: Flag.Boolean("dry-run").pipe(
      Flag.withDescription("Only tell what there is to do, and do nothing"),
      Flag.withDefault(false),
    ),
    json,
  },
  (asked) =>
    Effect.gen(function* () {
      const tasks = Array.isReadonlyArrayNonEmpty(asked.tasks) ? Array.dedupe(asked.tasks) : null;
      if (asked.isDry) {
        const due = yield* Effect.forEach(inOrder(tasks), (task) => explained(inquiry(Daily.due(task))));
        return yield* asked.json
          ? answer(DailyForecast, { due })
          : Effect.flatMap(forecast(due), (text) => Console.log(text));
      }
      const id = yield* Daily.work({ tasks });
      const { entries, ...summary } = yield* inquiry(DailyHistory.report(id, { only: "failed" }));
      yield* asked.json
        ? answer(DailySummary, summary)
        : Effect.flatMap(report(summary, entries.entries), (text) => Console.log(text));
      return yield* summary.run.failed > 0 ? Effect.fail(new Ended({ code: codes.attention })) : Effect.void;
    }),
).pipe(Command.withDescription("Do the daily work at once, all of it or some tasks, or tell what there is to do"));
