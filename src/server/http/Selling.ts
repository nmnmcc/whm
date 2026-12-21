import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Entering from "../Entering.ts";
import { inquiry, ofAccount, operation, withAccount } from "../Operation.ts";
import * as Selling from "../Selling.ts";

export const SellingLive = HttpApiBuilder.group(Api, "selling", (handlers) =>
  handlers.handleAll({
    assortment: ({ params }) => inquiry(ofAccount(params.id)(Selling.assortment)),
    choosable: ({ params, query }) => inquiry(ofAccount(params.id)(Selling.choosable(params.productId, query.cycle))),
    quote: ({ params, payload }) => inquiry(ofAccount(params.id)(Selling.quote(payload))),
    sell: ({ params, payload }) => operation(withAccount(params.id)(Selling.sell(payload))),
    enterService: ({ params, payload }) => operation(withAccount(params.id)(Entering.enterService(payload))),
    enterDomain: ({ params, payload }) => operation(withAccount(params.id)(Entering.enterDomain(payload))),
  }),
);
