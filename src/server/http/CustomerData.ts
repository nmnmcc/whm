import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as CustomerData from "../CustomerData.ts";
import { beyond } from "../database/Changes.ts";
import { change } from "./Customers.ts";
import { send } from "./Documents.ts";

export const CustomerDataLive = HttpApiBuilder.group(Api, "customerData", (handlers) =>
  handlers.handleAll({
    // Each download is logged, so none is given again from what was kept.
    file: (request) => Effect.andThen(beyond, Effect.flatMap(change(CustomerData.file(request.query))(request), send)),
  }),
);
