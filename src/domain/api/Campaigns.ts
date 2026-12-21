/** Mails to many customers: campaigns, and those that go out by themselves. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  CampaignEntry,
  CampaignInput,
  CampaignStart,
  CampaignStep,
  CampaignView,
  Reach,
  Receipt,
  ReceiptState,
} from "../Campaigns.ts";
import { Choices } from "../Conditions.ts";
import { NotFound, Refused } from "../Errors.ts";
import { FollowUpEntry, FollowUpInput, FollowUpView } from "../FollowUps.ts";
import { CampaignId, CustomerId, FollowUpId } from "../Ids.ts";
import { Mailed } from "../Mailings.ts";
import { Page } from "../Page.ts";
import { isHarmless, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const campaign = { id: CampaignId };
const followUp = { id: FollowUpId };

export class CampaignsApi extends HttpApiGroup.make("campaigns")
  .add(
    HttpApiEndpoint.get("list", "/campaigns", {
      query: { before: Schema.optionalKey(CampaignId) },
      success: Page(CampaignEntry),
      error,
    }),
    HttpApiEndpoint.get("get", "/campaigns/:id", { params: campaign, success: CampaignView, error }),
    /** Whom a campaign is for, and what became of the mail to each. */
    HttpApiEndpoint.get("receipts", "/campaigns/:id/recipients", {
      params: campaign,
      query: { before: Schema.optionalKey(CustomerId), state: Schema.optionalKey(ReceiptState) },
      success: Page(Receipt),
      error,
    }),
    HttpApiEndpoint.post("add", "/campaigns", { payload: CampaignInput, success: CampaignId, error }),
    /** Changes one that has not begun. */
    HttpApiEndpoint.put("edit", "/campaigns/:id", { params: campaign, payload: CampaignInput, error }),
    HttpApiEndpoint.post("copy", "/campaigns/:id/copy", { params: campaign, success: CampaignId, error }),
    /** Begins at a time, or at once if that has passed or is missing. Whom it is for is settled then. */
    HttpApiEndpoint.post("start", "/campaigns/:id/start", {
      params: campaign,
      payload: CampaignStart,
      error,
    }),
    /** Makes a draft of one that was planned, rests, goes on, ends early, or sends again what did not arrive. */
    HttpApiEndpoint.post("step", "/campaigns/:id/steps", {
      params: campaign,
      payload: Schema.Struct({ step: CampaignStep }),
      error,
    }),
    HttpApiEndpoint.delete("remove", "/campaigns/:id", { params: campaign, error }),
    /** How many customers some conditions mean now. It changes nothing. */
    HttpApiEndpoint.post("reach", "/reach", { payload: Reach, success: Mailed, error }).annotate(isHarmless, true),
    /** What conditions can name. */
    HttpApiEndpoint.get("choices", "/condition-choices", { success: Choices, error }),
  )
  .annotate(NeedsOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

export class FollowUpsApi extends HttpApiGroup.make("followUps")
  .add(
    HttpApiEndpoint.get("list", "/follow-ups", { success: Schema.Array(FollowUpEntry), error }),
    HttpApiEndpoint.get("get", "/follow-ups/:id", { params: followUp, success: FollowUpView, error }),
    HttpApiEndpoint.post("add", "/follow-ups", { payload: FollowUpInput, success: FollowUpId, error }),
    /** One that is switched on begins with this day. It does not make up for what was before. */
    HttpApiEndpoint.put("edit", "/follow-ups/:id", { params: followUp, payload: FollowUpInput, error }),
    HttpApiEndpoint.delete("remove", "/follow-ups/:id", { params: followUp, error }),
  )
  .annotate(NeedsOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
