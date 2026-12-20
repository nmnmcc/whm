import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { Forbidden } from "#domain/Errors";
import { grants } from "#domain/Permission";
import type { ReportName } from "#domain/Reports";

import { dispositionOf } from "../Attachments.ts";
import { inquiry } from "../Operation.ts";
import * as Reports from "../Reports.ts";

const send = ({ content, name, type }: Effect.Success<ReturnType<typeof Reports.file>>) =>
  HttpServerResponse.stream(content, {
    contentType: type,
    headers: {
      "cache-control": "private, no-store",
      "content-disposition": dispositionOf(name),
      "x-content-type-options": "nosniff",
    },
  });

/** Who asks for a report, if their role grants that one. */
const reader = (name: ReportName) =>
  Effect.gen(function* () {
    const { session } = yield* CurrentStaff;
    return grants(session.permissions, `reports.${name}`) ? session : yield* new Forbidden();
  });

export const ReportsLive = HttpApiBuilder.group(Api, "reports", (handlers) =>
  handlers.handleAll({
    get: ({ params: { name }, query }) => Effect.andThen(reader(name), inquiry(Reports.view(name, query))),
    file: ({ params: { name }, query }) =>
      Effect.flatMap(reader(name), (session) => Effect.map(inquiry(Reports.file(name, query, session)), send)),
  }),
);
