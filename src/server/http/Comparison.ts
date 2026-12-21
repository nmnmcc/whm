import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Comparison from "../Comparison.ts";
import { explained } from "./Elsewhere.ts";

export const ComparisonLive = HttpApiBuilder.group(Api, "comparison", (handlers) =>
  handlers.handleAll({
    compare: ({ params }) => explained(Comparison.view(params.id)),
    takeOver: ({ params, payload }) => explained(Comparison.takeOver(params.id, payload)),
    correct: ({ params, payload }) => explained(Comparison.correct(params.id, payload)),
    end: ({ params, payload }) => explained(Comparison.end(params.id, payload)),
  }),
);
