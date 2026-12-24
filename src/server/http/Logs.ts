import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Accounts from "../Accounts.ts";
import * as Colleagues from "../Colleagues.ts";
import * as Connections from "../Connections.ts";
import * as Daily from "../Daily.ts";
import * as DailyHistory from "../DailyHistory.ts";
import * as DailyRules from "../DailyRules.ts";
import * as DailySchedule from "../DailySchedule.ts";
import { beyond } from "../database/Changes.ts";
import * as Failures from "../Failures.ts";
import * as Health from "../Health.ts";
import * as Logs from "../Logs.ts";
import * as Notices from "../Notices.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Reports from "../Reports.ts";
import * as Search from "../Search.ts";
import * as Systems from "../Systems.ts";
import * as Timeline from "../Timeline.ts";
import * as Trend from "../Trend.ts";
import * as Watching from "../Watching.ts";
import { permitted } from "./Access.ts";
import { explained } from "./Elsewhere.ts";

export const LogsLive = HttpApiBuilder.group(Api, "logs", (handlers) =>
  handlers.handleAll({
    activities: ({ query }) => inquiry(Logs.activities(query)),
    calls: ({ query }) => inquiry(Logs.calls(query)),
    mistakes: ({ query }) => inquiry(Logs.mistakes(query)),
    timeline: ({ query }) => inquiry(Timeline.list(query)),
    failures: ({ query }) => inquiry(Failures.list(query)),
    failure: ({ params }) => inquiry(Failures.view(params.id)),
    retry: ({ params }) => operation(Failures.retry(params.id)),
    retryAll: ({ payload }) => operation(Failures.retryAll(payload)),
    dismiss: ({ params }) => operation(Failures.dismiss(params.id)),
    dailyRuns: ({ query }) => inquiry(DailyHistory.runs(query)),
    dailyLatest: () => inquiry(DailyHistory.latest),
    dailyRun: ({ params, query }) => inquiry(DailyHistory.report(params.id, query)),
    orderDaily: ({ payload }) => operation(Daily.order(payload)),
    dailyDays: () => inquiry(DailyHistory.days),
    dailyTasks: () => inquiry(DailyRules.plan),
    dailyTask: ({ params }) => inquiry(DailyHistory.taskHistory(params.task)),
    switchTask: ({ params, payload }) => operation(DailyRules.turn(params.task, payload.on)),
    dailySchedule: ({ query }) => inquiry(DailySchedule.list(query)),
    postpone: ({ payload }) =>
      Effect.andThen(
        Effect.flatMap(DailySchedule.needsOf(payload), (needs) => permitted(...needs)),
        DailySchedule.postpone(payload),
      ),
    // What a part finds can lie elsewhere than in the database.
    dailyDue: ({ params }) => Effect.andThen(beyond, explained(inquiry(Daily.due(params.task)))),
  }),
);

export const OverviewLive = HttpApiBuilder.group(Api, "overview", (handlers) =>
  handlers.handleAll({
    counts: () => inquiry(Reports.overview),
    search: ({ query }) => inquiry(Search.find(query)),
    searchList: ({ query }) => inquiry(Search.list(query)),
    record: ({ params }) => inquiry(Search.record(params.kind, params.id)),
    history: ({ params, query }) => inquiry(Timeline.of(params.kind, params.id, query)),
    health: () => inquiry(Health.state),
    systems: () => inquiry(Systems.list),
    checkSystems: () => Effect.asVoid(Effect.andThen(Watching.run, Connections.testAll)),
    firstSteps: () => inquiry(Health.firstSteps),
    notices: () => inquiry(Notices.all),
    readNotices: ({ payload }) => operation(Notices.settle(payload)),
    watched: () => inquiry(Notices.watched),
    watch: ({ payload: { about, watches } }) => operation(Notices.watch(about, watches)),
    trend: ({ query }) => inquiry(Trend.of(query.step)),
    onlineCustomers: () => inquiry(Accounts.present),
    onlineStaff: () => inquiry(Colleagues.present),
    income: () => inquiry(Reports.income),
  }),
);
