/** Mails to many customers: campaigns, and those that go out by themselves. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  CampaignEntry,
  CampaignFilter,
  CampaignInput,
  CampaignResumption,
  CampaignStart,
  CampaignStep,
  CampaignView,
  Reach,
  Reached,
  Reader,
  ReaderFilter,
  Readership,
} from "../Campaigns.ts";
import { Choices } from "../Conditions.ts";
import { NotFound, Refused } from "../Errors.ts";
import {
  FollowUpEntry,
  FollowUpInput,
  FollowUpMail,
  FollowUpMailFilter,
  FollowUpPlan,
  FollowUpView,
  Outlook,
} from "../FollowUps.ts";
import { CampaignId, CustomerId, FollowUpId, MailId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { Receipt, ReceiptFilter } from "../Receipts.ts";
import { Line } from "../Text.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const campaign = { id: CampaignId };
const followUp = { id: FollowUpId };

/** Mails that go to many customers at once. */
export class CampaignsApi extends HttpApiGroup.make("campaigns")
  .add(
    /** The campaigns, the newest first. */
    HttpApiEndpoint.get("list", "/campaigns", {
      query: CampaignFilter.fields,
      success: Page(CampaignEntry),
      error,
    }),
    /** A campaign: its mail, who gets it, and how far it is. */
    HttpApiEndpoint.get("get", "/campaigns/:id", { params: campaign, success: CampaignView, error }),
    /** Whom a campaign is for, and what became of the mail to each. */
    HttpApiEndpoint.get("receipts", "/campaigns/:id/recipients", {
      params: campaign,
      query: ReceiptFilter.fields,
      success: Page(Receipt),
      error,
    }),
    /** How many customers a campaign would go to now, how many it passes over, and which languages they read. */
    HttpApiEndpoint.get("readership", "/campaigns/:id/readership", { params: campaign, success: Readership, error }),
    /** Whom a campaign would go to now, whom it passes over and why, or who was left out. */
    HttpApiEndpoint.get("readers", "/campaigns/:id/readers", {
      params: campaign,
      query: ReaderFilter.fields,
      success: Page(Reader),
      error,
    }),
    /** Leaves a customer out of a draft, although the conditions mean them. */
    HttpApiEndpoint.put("exclude", "/campaigns/:id/excluded/:customer", {
      params: { ...campaign, customer: CustomerId },
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Takes a customer in again who was left out. */
    HttpApiEndpoint.delete("include", "/campaigns/:id/excluded/:customer", {
      params: { ...campaign, customer: CustomerId },
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Writes a campaign. Nothing is sent before it is started. */
    HttpApiEndpoint.post("add", "/campaigns", { payload: CampaignInput, success: CampaignId, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** Changes a draft. One that is planned is taken back first. */
    HttpApiEndpoint.put("edit", "/campaigns/:id", { params: campaign, payload: CampaignInput, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** Writes another campaign like this one, which is a draft. */
    HttpApiEndpoint.post("copy", "/campaigns/:id/copy", { params: campaign, success: CampaignId, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** Begins at a time, or in two minutes if none is given or it is nearer. Until then it can be taken back. Whom it is for is settled when it begins. */
    HttpApiEndpoint.post("start", "/campaigns/:id/start", {
      params: campaign,
      payload: CampaignStart,
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Goes on with one that rests, with portions of another size if need be, and with or without what has failed. */
    HttpApiEndpoint.post("resume", "/campaigns/:id/resume", {
      params: campaign,
      payload: CampaignResumption,
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Makes a draft of one that was planned, rests, ends early, or sends again what did not arrive. */
    HttpApiEndpoint.post("step", "/campaigns/:id/steps", {
      params: campaign,
      payload: Schema.Struct({ step: CampaignStep }),
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Deletes a campaign of which nothing is on its way: a draft, or one that was sent or cancelled. */
    HttpApiEndpoint.delete("remove", "/campaigns/:id", { params: campaign, error }).annotate(
      NeedsOfStaff,
      "customers.delete",
    ),
    /** How many customers some conditions mean now. It changes nothing. */
    HttpApiEndpoint.post("reach", "/reach", { payload: Reach, success: Reached, error }).annotate(
      NeedsOfStaff,
      "customers",
    ),
    /** What conditions can name. */
    HttpApiEndpoint.get("choices", "/condition-choices", { success: Choices, error }),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** Mails that go out by themselves some days before or after something. */
export class FollowUpsApi extends HttpApiGroup.make("followUps")
  .add(
    /** The mails that are sent some days before or after something, such as a renewal or an order. */
    HttpApiEndpoint.get("list", "/follow-ups", { success: Schema.Array(FollowUpEntry), error }),
    /** A mail that is sent some days before or after something, to whom, and what became of it so far. */
    HttpApiEndpoint.get("get", "/follow-ups/:id", { params: followUp, success: FollowUpView, error }),
    /** Who gets the mail in the next 60 days, as far as that is known today. As long as it is off, nobody does. */
    HttpApiEndpoint.get("plan", "/follow-ups/:id/plan", { params: followUp, success: FollowUpPlan, error }),
    /** What became of the mails whose day has come, and of those that were left out. The latest come first. */
    HttpApiEndpoint.get("mails", "/follow-ups/:id/mails", {
      params: followUp,
      query: FollowUpMailFilter.fields,
      success: Page(FollowUpMail),
      error,
    }),
    /** Who would get such a mail in the next 60 days. It changes nothing. */
    HttpApiEndpoint.post("outlook", "/follow-ups/outlook", {
      payload: Outlook,
      success: FollowUpPlan,
      error,
    }).annotate(NeedsOfStaff, "customers"),
    /** Adds a mail that is sent some days before or after something. */
    HttpApiEndpoint.post("add", "/follow-ups", { payload: FollowUpInput, success: FollowUpId, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** One that is switched on begins with this day. It does not make up for what was before. */
    HttpApiEndpoint.put("edit", "/follow-ups/:id", { params: followUp, payload: FollowUpInput, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** Switches the mail on or off, without a change of anything else. It begins with the day on which it is switched on. */
    HttpApiEndpoint.put("turn", "/follow-ups/:id/enabled", {
      params: followUp,
      payload: Schema.Struct({ enabled: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Leaves out one mail of the plan, which is named by what it goes out for. */
    HttpApiEndpoint.post("skip", "/follow-ups/:id/skipped", {
      params: followUp,
      payload: Schema.Struct({ event: Line }),
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Puts a mail back into the plan that staff have left out, unless its day has passed. */
    HttpApiEndpoint.delete("restore", "/follow-ups/:id/skipped/:mail", {
      params: { ...followUp, mail: MailId },
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Deletes the mail, so that nobody gets it any more. */
    HttpApiEndpoint.delete("remove", "/follow-ups/:id", { params: followUp, error }).annotate(
      NeedsOfStaff,
      "customers.delete",
    ),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
