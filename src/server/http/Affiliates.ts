import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Affiliates from "../Affiliates.ts";
import { inquiry, operation } from "../Operation.ts";
import { changeOwn, readOwn } from "./Account.ts";

export const AffiliateLive = HttpApiBuilder.group(Api, "affiliate", (handlers) =>
  handlers.handleAll({
    get: () => readOwn(Affiliates.view),
    join: () => changeOwn(Affiliates.join()),
    commissions: ({ query }) => readOwn(Affiliates.commissionList(query)),
    payouts: ({ query }) => readOwn(Affiliates.payoutList(query)),
    payOut: () => changeOwn(Affiliates.payOut()),
  }),
);

export const AffiliateLinksLive = HttpApiBuilder.group(Api, "affiliateLinks", (handlers) =>
  handlers.handleAll({ visit: ({ params }) => Affiliates.visit(params.code) }),
);

export const StaffAffiliatesLive = HttpApiBuilder.group(Api, "staffAffiliates", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Affiliates.staffList(query)),
    get: ({ params }) => inquiry(Affiliates.staffView(params.id)),
    edit: ({ params, payload }) => operation(Affiliates.withAffiliate(params.id)(Affiliates.agree(payload))),
    disagree: ({ params }) => operation(Affiliates.withAffiliate(params.id)(Affiliates.agree(null))),
    commissions: ({ params, query }) => inquiry(Affiliates.staffCommissionList(params.id, query)),
    approve: ({ params }) => operation(Affiliates.withEarnerOf(params.id)(Affiliates.approve(params.id))),
    reverse: ({ params }) => operation(Affiliates.withEarnerOf(params.id)(Affiliates.reverse(params.id))),
    payouts: ({ params, query }) => inquiry(Affiliates.staffPayoutList(params.id, query)),
    settle: ({ params, payload }) => operation(Affiliates.withAffiliate(params.id)(Affiliates.settle(payload))),
  }),
);
