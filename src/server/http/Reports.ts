import { Array, Effect, type Stream } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { changingOf, ExportKind, neededFor } from "#domain/Exports";
import type { ExportId } from "#domain/Ids";
import { grants } from "#domain/Permission";
import { type ReportName, TalliedReport } from "#domain/Reports";

import { dispositionOf } from "../Attachments.ts";
import * as BooksByMonth from "../BooksByMonth.ts";
import * as Dispatches from "../Dispatches.ts";
import * as Exports from "../Exports.ts";
import * as Journal from "../Journal.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Reports from "../Reports.ts";
import { permitted } from "./Access.ts";

/** Answers with a file for a spreadsheet. */
export const send = <E>({
  content,
  name,
  type,
}: {
  readonly content: Stream.Stream<Uint8Array, E>;
  readonly name: string;
  readonly type: string;
}) =>
  HttpServerResponse.stream(content, {
    contentType: type,
    headers: {
      "cache-control": "private, no-store",
      "content-disposition": dispositionOf(name),
      "x-content-type-options": "nosniff",
    },
  });

/** Who asks for a report, if their role grants that one. */
const reader = (name: ReportName) => permitted(`reports.${name}`);

/** An export that is kept, if whoever asks may see what it holds. */
const kept = (id: ExportId) => Effect.tap(inquiry(Exports.get(id)), ({ kind }) => permitted(neededFor[kind]));

export const ReportsLive = HttpApiBuilder.group(Api, "reports", (handlers) =>
  handlers.handleAll({
    figures: () =>
      Effect.flatMap(CurrentStaff, ({ session }) =>
        inquiry(
          Reports.figures(
            Array.filter(TalliedReport.literals, (name) => grants(session.permissions, `reports.${name}`)),
          ),
        ),
      ),
    get: ({ params: { name }, query }) => Effect.andThen(reader(name), inquiry(Reports.view(name, query))),
    file: ({ params: { name }, query }) =>
      Effect.flatMap(reader(name), (session) => Effect.map(inquiry(Reports.file(name, query, session)), send)),
    exports: () =>
      Effect.flatMap(CurrentStaff, ({ session }) =>
        Effect.map(
          inquiry(Exports.list),
          Array.filter(({ kind }) => grants(session.permissions, neededFor[kind])),
        ),
      ),
    exportFigures: () =>
      Effect.flatMap(CurrentStaff, ({ session }) =>
        inquiry(
          Exports.figures(Array.filter(ExportKind.literals, (kind) => grants(session.permissions, neededFor[kind]))),
        ),
      ),
    previewExport: ({ payload }) =>
      Effect.andThen(permitted(neededFor[payload.kind]), inquiry(Exports.preview(payload))),
    export: ({ params }) => kept(params.id),
    addExport: ({ payload }) => Effect.andThen(permitted(changingOf(payload.kind)), operation(Exports.add(payload))),
    editExport: ({ params, payload }) =>
      Effect.flatMap(kept(params.id), ({ kind }) =>
        Effect.andThen(
          permitted(changingOf(kind), changingOf(payload.kind)),
          operation(Exports.edit(params.id, payload)),
        ),
      ),
    removeExport: ({ params }) =>
      Effect.flatMap(kept(params.id), ({ kind }) =>
        Effect.andThen(permitted(changingOf(kind)), operation(Exports.remove(params.id))),
      ),
    exportFile: ({ params }) =>
      Effect.andThen(
        kept(params.id),
        Effect.flatMap(CurrentStaff, ({ session }) => Effect.map(inquiry(Exports.file(params.id, session)), send)),
      ),
    dispatches: () => inquiry(Dispatches.list),
    dispatchRecipients: () => inquiry(Dispatches.recipients),
    addDispatch: ({ payload }) => operation(Dispatches.add(payload)),
    editDispatch: ({ params, payload }) => operation(Dispatches.edit(params.id, payload)),
    switchDispatch: ({ params, payload }) => operation(Dispatches.turn(params.id, payload.enabled)),
    sendDispatch: ({ params }) => operation(Dispatches.send(params.id)),
    removeDispatch: ({ params }) => operation(Dispatches.remove(params.id)),
    books: ({ query }) => inquiry(Journal.view(query)),
    booksYear: ({ query }) => inquiry(BooksByMonth.year(query)),
    booksMonth: ({ params }) => inquiry(BooksByMonth.view(params.month)),
    booksEntries: ({ params, query }) =>
      Effect.flatMap(CurrentStaff, ({ session }) => inquiry(BooksByMonth.entries(params.month, query, session))),
    handOverBooks: ({ params }) => operation(BooksByMonth.handOver(params.month)),
    takeBooksBack: ({ params }) => operation(BooksByMonth.takeBack(params.id)),
    journal: ({ query }) =>
      Effect.flatMap(CurrentStaff, ({ session }) => Effect.map(inquiry(Journal.journal(query, session)), send)),
    datev: ({ query }) => Effect.map(inquiry(Journal.datev(query)), send),
  }),
);
