import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import { dispositionOf } from "../Attachments.ts";
import * as Exports from "../Exports.ts";
import { inquiry, operation } from "../Operation.ts";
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

export const ReportsLive = HttpApiBuilder.group(Api, "reports", (handlers) =>
  handlers.handleAll({
    get: ({ params, query }) => inquiry(Reports.view(params.name, query)),
    file: ({ params, query }) =>
      Effect.flatMap(CurrentStaff, ({ session }) =>
        Effect.map(inquiry(Reports.file(params.name, query, session)), send),
      ),
    exports: () => inquiry(Exports.list),
    export: ({ params }) => inquiry(Exports.get(params.id)),
    addExport: ({ payload }) => operation(Exports.add(payload)),
    editExport: ({ params, payload }) => operation(Exports.edit(params.id, payload)),
    removeExport: ({ params }) => operation(Exports.remove(params.id)),
    exportFile: ({ params }) =>
      Effect.flatMap(CurrentStaff, ({ session }) => Effect.map(inquiry(Exports.file(params.id, session)), send)),
  }),
);
