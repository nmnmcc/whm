import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { inquiry, operation } from "../Operation.ts";
import * as PriceChanges from "../PriceChanges.ts";

export const PriceChangesLive = HttpApiBuilder.group(Api, "priceChanges", (handlers) =>
  handlers.handleAll({
    choices: () => inquiry(PriceChanges.choices),
    preview: ({ payload }) => inquiry(PriceChanges.preview(payload)),
    make: ({ payload }) => operation(PriceChanges.make(payload)),
  }),
);
