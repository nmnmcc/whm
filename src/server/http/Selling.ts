import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";
import { isRelinked } from "#domain/Services";

import * as Entering from "../Entering.ts";
import { inquiry, ofAccount, operation, withAccount } from "../Operation.ts";
import * as Selling from "../Selling.ts";
import { permitted } from "./Access.ts";

export const SellingLive = HttpApiBuilder.group(Api, "selling", (handlers) =>
  handlers.handleAll({
    assortment: ({ params }) => inquiry(ofAccount(params.id)(Selling.assortment)),
    choosable: ({ params, query }) => inquiry(ofAccount(params.id)(Selling.choosable(params.productId, query.cycle))),
    quote: ({ params, payload, query }) => inquiry(ofAccount(params.id)(Selling.quote(payload, query.language))),
    sell: ({ params, payload }) => operation(withAccount(params.id)(Selling.sell(payload))),
    enterService: ({ params, payload }) =>
      Effect.andThen(
        isRelinked({ serverId: null, username: "" }, payload) ? permitted("services.passwords") : Effect.void,
        operation(withAccount(params.id)(Entering.enterService(payload))),
      ),
    enterDomain: ({ params, payload }) => operation(withAccount(params.id)(Entering.enterDomain(payload))),
  }),
);
