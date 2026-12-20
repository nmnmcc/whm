import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Logs from "../Logs.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Reports from "../Reports.ts";

export const LogsLive = HttpApiBuilder.group(Api, "logs", (handlers) =>
  handlers.handleAll({
    activities: ({ query }) => inquiry(Logs.activities(query)),
    calls: ({ query }) => inquiry(Logs.calls(query)),
    failures: ({ query }) => inquiry(Logs.failures(query)),
    retry: ({ params }) => operation(Logs.retry(params.id)),
    retryAll: () => operation(Logs.retryAll),
    dismiss: ({ params }) => operation(Logs.dismiss(params.id)),
    orderDaily: () => operation(Logs.orderDaily),
  }),
);

export const OverviewLive = HttpApiBuilder.group(Api, "overview", (handlers) =>
  handlers.handleAll({
    counts: () => inquiry(Reports.overview),
    income: () => inquiry(Reports.income),
  }),
);
