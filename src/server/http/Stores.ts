import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { inquiry, operation } from "../Operation.ts";
import * as Stores from "../stores/Stores.ts";
import { explained } from "./Elsewhere.ts";

export const StoresLive = HttpApiBuilder.group(Api, "stores", (handlers) =>
  handlers.handleAll({
    files: () => inquiry(Stores.view),
    addStore: ({ payload }) => explained(Stores.add(payload)),
    editStore: ({ params, payload }) => explained(Stores.edit(params.id, payload)),
    removeStore: ({ params }) => operation(Stores.remove(params.id)),
    saveHomes: ({ payload }) => operation(Stores.saveHomes(payload)),
    moveFiles: () => operation(Effect.asVoid(Stores.resume)),
  }),
);
