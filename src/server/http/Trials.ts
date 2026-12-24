import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { inquiry } from "../Operation.ts";
import * as Trials from "../Trials.ts";
import { explained } from "./Elsewhere.ts";

export const TrialsLive = HttpApiBuilder.group(Api, "trials", (handlers) =>
  handlers.handleAll({
    trials: ({ params }) => inquiry(Trials.list(params.id)),
    trial: ({ params }) => inquiry(Trials.view(params.id, params.trial)),
    tryProduct: ({ params, payload }) => explained(Trials.run(params.id, payload)),
    endTrial: ({ params }) => explained(Trials.endOf(params.id, params.trial)),
  }),
);
