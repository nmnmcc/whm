/** The affiliate programme, for those who take part in it, and the visitors whom they bring. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import {
  AffiliateChoice,
  AffiliateProgram,
  AffiliateView,
  CommissionEntry,
  CommissionFilter,
  PayoutEntry,
  PayoutFilter,
  PayoutToCredit,
} from "../Affiliates.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { PayoutRequestId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { PayoutWish } from "../Payouts.ts";
import { Line } from "../Text.ts";
import { AreaOfCustomer, Confirmed, CustomerAccess, NeedsOfCustomer, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];

/** The affiliate programme, for those who take part in it. */
export class AffiliateApi extends HttpApiGroup.make("affiliate")
  .add(
    /** Nothing if the customer has not joined. */
    HttpApiEndpoint.get("get", "/affiliate", { success: Schema.NullOr(AffiliateView), error }),
    /** What the account earns by bringing others, or would earn if it joined, with each product of the store. */
    HttpApiEndpoint.get("program", "/affiliate/program", { success: AffiliateProgram, error }),
    /** Begins to recommend the shop. What the account has as an affiliate then has the link to pass on. */
    HttpApiEndpoint.post("join", "/affiliate", { payload: AffiliateChoice, error }).annotate(
      NeedsOfCustomer,
      "affiliate",
    ),
    /** Has the link end with another code. The link that was passed on before leads to nobody any more. */
    HttpApiEndpoint.put("rename", "/affiliate", { payload: AffiliateChoice, error }).annotate(
      NeedsOfCustomer,
      "affiliate",
    ),
    /** What the affiliate has earned, the newest first. */
    HttpApiEndpoint.get("commissions", "/affiliate/commissions", {
      query: CommissionFilter,
      success: Page(CommissionEntry),
      error,
    }),
    /** The same list as a file for a spreadsheet (CSV), all of it at once. */
    HttpApiEndpoint.get("commissionsFile", "/affiliate/commissions/file", {
      success: HttpApiSchema.StreamUint8Array({ contentType: "text/csv" }),
      error,
    }),
    /** What was paid to the affiliate, the newest first. */
    HttpApiEndpoint.get("payouts", "/affiliate/payouts", { query: PayoutFilter, success: Page(PayoutEntry), error }),
    /** Turns some of what can be paid out into credit, at once. */
    HttpApiEndpoint.post("payOut", "/affiliate/payouts", { payload: PayoutToCredit, error }).annotate(
      NeedsOfCustomer,
      "affiliate",
    ),
    /** Asks for some of what can be paid out to be sent to a bank account. Staff send it, and the customer gets a mail. */
    HttpApiEndpoint.post("requestPayout", "/affiliate/payout-requests", {
      payload: PayoutWish,
      error: [...error, TooMany],
    })
      .annotate(NeedsOfCustomer, "affiliate")
      .middleware(Confirmed),
    /** Withdraws such a request that staff have not dealt with. */
    HttpApiEndpoint.delete("withdrawPayout", "/affiliate/payout-requests/:id", {
      params: { id: PayoutRequestId },
      error,
    }).annotate(NeedsOfCustomer, "affiliate"),
  )
  .annotate(AreaOfCustomer, "affiliate")
  .middleware(CustomerAccess) {}

/** The links of affiliates, for the visitors who follow them. */
export class AffiliateLinksApi extends HttpApiGroup.make("affiliateLinks")
  .add(
    /** Notes that somebody has followed the link of an affiliate. */
    HttpApiEndpoint.post("visit", "/affiliate-links/:code/visits", { params: { code: Line }, error }),
  )
  .middleware(VisitorAccess) {}
