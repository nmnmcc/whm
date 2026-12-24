import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Connections from "../Connections.ts";
import { inquiry } from "../Operation.ts";

export const ConnectionsLive = HttpApiBuilder.group(Api, "connections", (handlers) =>
  handlers.handleAll({
    list: () => inquiry(Connections.list),
    test: ({ payload }) => Connections.test(payload),
    testAll: () => Connections.testAll,
  }),
);
