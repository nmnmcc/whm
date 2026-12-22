import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as DailyHistory from "../DailyHistory.ts";
import * as FirstPage from "../FirstPage.ts";
import * as Health from "../Health.ts";
import * as Logs from "../Logs.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Reports from "../Reports.ts";
import * as Search from "../Search.ts";

export const LogsLive = HttpApiBuilder.group(Api, "logs", (handlers) =>
  handlers.handleAll({
    activities: ({ query }) => inquiry(Logs.activities(query)),
    calls: ({ query }) => inquiry(Logs.calls(query)),
    mistakes: ({ query }) => inquiry(Logs.mistakes(query)),
    failures: ({ query }) => inquiry(Logs.failures(query)),
    retry: ({ params }) => operation(Logs.retry(params.id)),
    retryAll: () => operation(Logs.retryAll),
    dismiss: ({ params }) => operation(Logs.dismiss(params.id)),
    dailyDays: ({ query }) => inquiry(DailyHistory.days(query)),
    dailyDay: ({ params, query }) => inquiry(DailyHistory.day(params.day, query)),
    orderDaily: () => operation(Logs.orderDaily),
  }),
);

export const OverviewLive = HttpApiBuilder.group(Api, "overview", (handlers) =>
  handlers.handleAll({
    counts: () => inquiry(Reports.overview),
    search: ({ query }) => inquiry(Search.find(query)),
    health: () => inquiry(Health.state),
    firstSteps: () => inquiry(Health.firstSteps),
    arrangement: () => inquiry(FirstPage.arrangement),
    arrange: ({ payload }) => operation(FirstPage.arrange(payload.parts)),
    trend: ({ query }) => inquiry(FirstPage.trend(query.step)),
    onlineCustomers: () => inquiry(FirstPage.onlineCustomers),
    onlineStaff: () => inquiry(FirstPage.onlineStaff),
    income: () => inquiry(Reports.income),
  }),
);
