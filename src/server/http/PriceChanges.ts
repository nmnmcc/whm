import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { inquiry, operation } from "../Operation.ts";
import * as PriceChanges from "../PriceChanges.ts";

export const PriceChangesLive = HttpApiBuilder.group(Api, "priceChanges", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(PriceChanges.list(query)),
    counts: () => inquiry(PriceChanges.counts),
    get: ({ params: { id } }) => inquiry(PriceChanges.view(id)),
    items: ({ params: { id }, query }) => inquiry(PriceChanges.entries(id, query)),
    choices: () => inquiry(PriceChanges.choices),
    preview: ({ payload }) => inquiry(PriceChanges.preview(payload)),
    plan: ({ payload }) => operation(PriceChanges.plan(payload)),
    withdraw: ({ params: { id } }) => operation(PriceChanges.withdraw(id)),
  }),
);
