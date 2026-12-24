import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Connections from "../Connections.ts";
import * as Modules from "../Modules.ts";
import { inquiry } from "../Operation.ts";
import { explained } from "./Elsewhere.ts";

export const ConnectionsLive = HttpApiBuilder.group(Api, "connections", (handlers) =>
  handlers.handleAll({
    list: () => inquiry(Connections.list),
    account: ({ params }) => inquiry(Connections.account(params.kind, params.name)),
    saveAccount: ({ params, payload }) => explained(Connections.save(params.kind, { name: params.name, ...payload })),
    replaceSecret: ({ params, payload }) =>
      explained(Modules.replaceSecret(params.kind, params.name, params.setting, payload)),
    test: ({ payload }) => Connections.test(payload),
    testAll: () => Connections.testAll,
  }),
);
