import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentCustomer, CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import * as Affiliates from "../Affiliates.ts";
import { inquiry, operation, withAccount } from "../Operation.ts";
import * as OwnAffiliate from "../OwnAffiliate.ts";
import * as PayoutRequests from "../PayoutRequests.ts";
import * as Transfers from "../Transfers.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { send } from "./Reports.ts";

export const AffiliateLive = HttpApiBuilder.group(Api, "affiliate", (handlers) =>
  handlers.handleAll({
    get: () => readOwn(OwnAffiliate.view),
    program: () => readOwn(OwnAffiliate.program),
    join: ({ payload }) => changeOwn(Effect.asVoid(Affiliates.join(payload))),
    rename: ({ payload }) => changeOwn(Affiliates.rename(payload)),
    commissions: ({ query }) => readOwn(Affiliates.commissionList(query)),
    commissionsFile: () =>
      Effect.flatMap(CurrentCustomer, ({ session }) => Effect.map(readOwn(OwnAffiliate.file(session)), send)),
    payouts: ({ query }) => readOwn(Affiliates.payoutList(query)),
    payOut: ({ payload }) => changeOwn(Affiliates.payOut(payload)),
    requestPayout: ({ payload }) => changeOwn(PayoutRequests.request("commission", payload)),
    withdrawPayout: ({ params }) => changeOwn(PayoutRequests.withdraw("commission", params.id)),
  }),
);

export const AffiliateLinksLive = HttpApiBuilder.group(Api, "affiliateLinks", (handlers) =>
  handlers.handleAll({ visit: ({ params }) => Affiliates.visit(params.code) }),
);

export const StaffAffiliatesLive = HttpApiBuilder.group(Api, "staffAffiliates", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Affiliates.staffList(query)),
    enrol: ({ payload }) => operation(withAccount(payload.customerId)(Affiliates.join())),
    get: ({ params }) => inquiry(Affiliates.staffView(params.id)),
    figures: () => inquiry(Affiliates.figures),
    pay: ({ payload }) => Affiliates.paySeveral(payload),
    transfers: ({ query }) => Effect.map(inquiry(Transfers.sepa(query)), send),
    transfersTable: ({ query }) =>
      Effect.flatMap(CurrentStaff, ({ session }) => Effect.map(inquiry(Transfers.table(query, session)), send)),
    edit: ({ params, payload }) => operation(Affiliates.withAffiliate(params.id)(Affiliates.change(payload))),
    brought: ({ params, query }) => inquiry(Affiliates.brought(params.id, query)),
    commissions: ({ params, query }) => inquiry(Affiliates.staffCommissionList(params.id, query)),
    approve: ({ params }) => operation(Affiliates.withEarnerOf(params.id)(Affiliates.approve(params.id))),
    reverse: ({ params }) => operation(Affiliates.withEarnerOf(params.id)(Affiliates.reverse(params.id))),
    payouts: ({ params, query }) => inquiry(Affiliates.staffPayoutList(params.id, query)),
  }),
);
