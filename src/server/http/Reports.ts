import { Array, Effect, type Stream } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { Forbidden } from "#domain/Errors";
import { changingOf, type ExportKind, neededFor } from "#domain/Exports";
import type { ExportId } from "#domain/Ids";
import { grants, type Permission } from "#domain/Permission";
import type { ReportName } from "#domain/Reports";

import { dispositionOf } from "../Attachments.ts";
import * as Exports from "../Exports.ts";
import * as Journal from "../Journal.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Reports from "../Reports.ts";

const send = <E>({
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
const reader = (name: ReportName) =>
  Effect.gen(function* () {
    const { session } = yield* CurrentStaff;
    return grants(session.permissions, `reports.${name}`) ? session : yield* new Forbidden();
  });

/** Who does something with exports, if their role grants it for each kind of record concerned. */
const allowed = (needed: (kind: ExportKind) => Permission, ...kinds: ReadonlyArray<ExportKind>) =>
  Effect.gen(function* () {
    const { session } = yield* CurrentStaff;
    const may = Array.every(kinds, (kind) => grants(session.permissions, needed(kind)));
    return may ? session : yield* new Forbidden();
  });

const seeing = (kind: ExportKind) => neededFor[kind];

/** An export that is kept, if whoever asks may see what it holds. */
const kept = (id: ExportId) => Effect.tap(inquiry(Exports.get(id)), ({ kind }) => allowed(seeing, kind));

export const ReportsLive = HttpApiBuilder.group(Api, "reports", (handlers) =>
  handlers.handleAll({
    get: ({ params: { name }, query }) => Effect.andThen(reader(name), inquiry(Reports.view(name, query))),
    file: ({ params: { name }, query }) =>
      Effect.flatMap(reader(name), (session) => Effect.map(inquiry(Reports.file(name, query, session)), send)),
    exports: () =>
      Effect.flatMap(CurrentStaff, ({ session }) =>
        Effect.map(
          inquiry(Exports.list),
          Array.filter(({ kind }) => grants(session.permissions, seeing(kind))),
        ),
      ),
    export: ({ params }) => kept(params.id),
    addExport: ({ payload }) => Effect.andThen(allowed(changingOf, payload.kind), operation(Exports.add(payload))),
    editExport: ({ params, payload }) =>
      Effect.flatMap(kept(params.id), ({ kind }) =>
        Effect.andThen(allowed(changingOf, kind, payload.kind), operation(Exports.edit(params.id, payload))),
      ),
    removeExport: ({ params }) =>
      Effect.flatMap(kept(params.id), ({ kind }) =>
        Effect.andThen(allowed(changingOf, kind), operation(Exports.remove(params.id))),
      ),
    exportFile: ({ params }) =>
      Effect.andThen(
        kept(params.id),
        Effect.flatMap(CurrentStaff, ({ session }) => Effect.map(inquiry(Exports.file(params.id, session)), send)),
      ),
    books: ({ query }) => inquiry(Journal.view(query)),
    journal: ({ query }) =>
      Effect.flatMap(CurrentStaff, ({ session }) => Effect.map(inquiry(Journal.journal(query, session)), send)),
    datev: ({ query }) => Effect.map(inquiry(Journal.datev(query)), send),
  }),
);
