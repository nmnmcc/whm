/** The affiliates, for staff. */
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import {
  AffiliateChange,
  AffiliateEntry,
  AffiliateFigures,
  AffiliateFilter,
  BroughtEntry,
  BroughtFilter,
  CommissionFilter,
  CommissionPayouts,
  NewAffiliate,
  PayoutEntry,
  PayoutFilter,
  StaffAffiliateView,
  StaffCommissionEntry,
  TransferFile,
} from "../Affiliates.ts";
import { NotFound, Refused } from "../Errors.ts";
import { AffiliateId, CommissionId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { Refusals } from "../Several.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: AffiliateId };
const commission = { id: CommissionId };

export class StaffAffiliatesApi extends HttpApiGroup.make("staffAffiliates")
  .add(
    /** The affiliates, the newest first. */
    HttpApiEndpoint.get("list", "/affiliates", { query: AffiliateFilter, success: Page(AffiliateEntry), error }),
    /** What all affiliates have earned together, and how many have enough to be paid. */
    HttpApiEndpoint.get("figures", "/affiliates/figures", { success: AffiliateFigures, error }),
    /**
     * Pays commission to several affiliates at once. What becomes credit is there immediately; everything else you have
     * paid yourself, and this notes it. Those who get credit or a transfer to their account are told by mail. Answers
     * those who were left as they are, and why.
     */
    HttpApiEndpoint.post("pay", "/affiliates/payouts", {
      payload: CommissionPayouts,
      success: Refusals(AffiliateId),
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /**
     * Commission of some affiliates as SEPA transfers from your account to the ones that they have named. Banks take the file as an order (ISO 20022, pain.001.001.09).
     * Elsewhere only the end of an account number is told, so this needs the permission to pay.
     */
    HttpApiEndpoint.get("transfers", "/affiliates/transfers/sepa", {
      query: TransferFile,
      success: HttpApiSchema.StreamUint8Array({ contentType: "application/xml" }),
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** The same transfers as a table for a spreadsheet, in any currency and to any account. */
    HttpApiEndpoint.get("transfersTable", "/affiliates/transfers/table", {
      query: TransferFile,
      success: HttpApiSchema.StreamUint8Array({ contentType: "text/csv" }),
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Makes a customer an affiliate, as they can do by themselves, so that staff can say who brought an order. */
    HttpApiEndpoint.post("enrol", "/affiliates", { payload: NewAffiliate, success: AffiliateId, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** An affiliate: what they get, and what they have earned. */
    HttpApiEndpoint.get("get", "/affiliates/:id", { params, success: StaffAffiliateView, error }),
    /** Changes the code of the link of an affiliate, or what they get. */
    HttpApiEndpoint.put("edit", "/affiliates/:id", { params, payload: AffiliateChange, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** What was bought through an affiliate, the latest first. */
    HttpApiEndpoint.get("brought", "/affiliates/:id/referrals", {
      params,
      query: BroughtFilter,
      success: Page(BroughtEntry),
      error,
    }),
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
  )
  .annotate(AreaOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
