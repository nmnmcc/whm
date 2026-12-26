import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentCustomer } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import * as Books from "../Books.ts";
import { statementPdf } from "../documents/Documents.ts";
import * as StatementSending from "../StatementSending.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { change, read } from "./Customers.ts";
import { send } from "./Documents.ts";
import * as Reports from "./Reports.ts";

export const StatementsLive = HttpApiBuilder.group(Api, "statements", (handlers) =>
  handlers.handleAll({
    get: ({ query }) => readOwn(Books.statement(query)),
    document: ({ query }) => Effect.flatMap(readOwn(statementPdf(query)), send),
    file: ({ query }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => Effect.map(readOwn(Books.file(session, query)), Reports.send)),
    sending: () => readOwn(StatementSending.view),
    chooseSending: ({ payload }) => changeOwn(StatementSending.choose(payload)),
  }),
);

export const StaffStatementsLive = HttpApiBuilder.group(Api, "staffStatements", (handlers) =>
  handlers.handleAll({
    get: (request) => read(Books.statement(request.query))(request),
    document: (request) => Effect.flatMap(read(statementPdf(request.query))(request), send),
    send: (request) => change(Books.send(request.payload))(request),
  }),
);
