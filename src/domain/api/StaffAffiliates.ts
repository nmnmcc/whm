/** The affiliates, for staff. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  AffiliateEntry,
  AffiliateFilter,
  AffiliateTerms,
  CommissionFilter,
  PayoutEntry,
  PayoutFilter,
  Settlement,
  StaffAffiliateView,
  StaffCommissionEntry,
} from "../Affiliates.ts";
import { NotFound, Refused } from "../Errors.ts";
import { AffiliateId, CommissionId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: AffiliateId };
const commission = { id: CommissionId };

export class StaffAffiliatesApi extends HttpApiGroup.make("staffAffiliates")
  .add(
    /** The affiliates, the newest first. */
    HttpApiEndpoint.get("list", "/affiliates", { query: AffiliateFilter, success: Page(AffiliateEntry), error }),
    /** An affiliate: what they get, and what they have earned. */
    HttpApiEndpoint.get("get", "/affiliates/:id", { params, success: StaffAffiliateView, error }),
    /** Changes what an affiliate gets. */
    HttpApiEndpoint.put("edit", "/affiliates/:id", { params, payload: AffiliateTerms, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** What an affiliate has earned, the newest first. */
    HttpApiEndpoint.get("commissions", "/affiliates/:id/commissions", {
      params,
      query: CommissionFilter,
      success: Page(StaffCommissionEntry),
      error,
    }),
    /** Lets a commission be paid before its time. */
    HttpApiEndpoint.post("approve", "/commissions/:id/approval", { params: commission, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Takes a commission back. */
    HttpApiEndpoint.post("reverse", "/commissions/:id/reversal", { params: commission, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** What was paid to an affiliate, the newest first. */
    HttpApiEndpoint.get("payouts", "/affiliates/:id/payouts", {
      params,
      query: PayoutFilter,
      success: Page(PayoutEntry),
      error,
    }),
    /** Turns what an affiliate has earned into credit, or notes what staff have paid them otherwise. */
    HttpApiEndpoint.post("settle", "/affiliates/:id/payouts", { params, payload: Settlement, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
  )
  .annotate(AreaOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
