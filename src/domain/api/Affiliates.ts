/** The affiliate programme, for those who take part in it, and the visitors whom they bring. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AffiliateView, CommissionEntry, CommissionFilter, PayoutEntry, PayoutFilter } from "../Affiliates.ts";
import { NotFound, Refused } from "../Errors.ts";
import { Page } from "../Page.ts";
import { Line } from "../Text.ts";
import { AreaOfCustomer, CustomerAccess, NeedsOfCustomer, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];

/** The affiliate programme, for those who take part in it. */
export class AffiliateApi extends HttpApiGroup.make("affiliate")
  .add(
    /** Nothing if the customer has not joined. */
    HttpApiEndpoint.get("get", "/affiliate", { success: Schema.NullOr(AffiliateView), error }),
    /** Begins to recommend the shop. What the account has as an affiliate then has the link to pass on. */
    HttpApiEndpoint.post("join", "/affiliate", { error }).annotate(NeedsOfCustomer, "affiliate"),
    /** What the affiliate has earned, the newest first. */
    HttpApiEndpoint.get("commissions", "/affiliate/commissions", {
      query: CommissionFilter,
      success: Page(CommissionEntry),
      error,
    }),
    /** What was paid to the affiliate, the newest first. */
    HttpApiEndpoint.get("payouts", "/affiliate/payouts", { query: PayoutFilter, success: Page(PayoutEntry), error }),
    /** Turns all that can be paid out into credit. */
    HttpApiEndpoint.post("payOut", "/affiliate/payouts", { error }).annotate(NeedsOfCustomer, "affiliate"),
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
