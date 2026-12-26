import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentUser } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import * as Applications from "../Applications.ts";
import * as Connections from "../Connections.ts";
import { inquiry, operation } from "../Operation.ts";
import * as SigningKeys from "../SigningKeys.ts";

export const ConsentsLive = HttpApiBuilder.group(Api, "consents", (handlers) =>
  handlers.handleAll({
    list: () => Effect.flatMap(CurrentUser, ({ session }) => inquiry(Applications.allowed(session.id))),
    withdraw: ({ params }) =>
      Effect.flatMap(CurrentUser, ({ session }) => operation(Applications.withdraw(session.id, params.id))),
    question: ({ query }) =>
      Effect.flatMap(CurrentUser, ({ session }) => inquiry(Applications.question(query.request, session.id))),
    allow: ({ payload }) =>
      Effect.flatMap(CurrentUser, ({ session }) => operation(Applications.allow(payload.request, session.id))),
    deny: ({ payload }) => inquiry(Applications.deny(payload.request)),
  }),
);

export const ApplicationsLive = HttpApiBuilder.group(Api, "applications", (handlers) =>
  handlers.handleAll({
    list: () => inquiry(Applications.list),
    get: ({ params }) => inquiry(Connections.application(params.id)),
    add: ({ payload }) => operation(Applications.add(payload)),
    edit: ({ params, payload }) => operation(Applications.edit(params.id, payload)),
    replaceSecret: ({ params, payload }) => operation(Applications.replaceSecret(params.id, payload)),
    endSecret: ({ params }) => operation(Applications.endSecret(params.id, params.secret)),
    replaceKey: () => operation(SigningKeys.replace),
    remove: ({ params }) => operation(Applications.remove(params.id)),
  }),
);
