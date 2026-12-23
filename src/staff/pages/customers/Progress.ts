/** The states of a campaign and of its mails. */
import type { Html } from "effect/ui/html";

import { Status, type Mood } from "#components/Show";
import type { Wording } from "#components/Words";
import type { CampaignStatus, ReceiptState } from "#domain/Campaigns";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

const campaignMoods: Readonly<Record<CampaignStatus, Mood>> = {
  draft: "quiet",
  scheduled: "quiet",
  sending: "good",
  // Somebody has to decide how it goes on.
  paused: "warn",
  sent: "good",
  cancelled: "quiet",
};

export const CampaignBadge = <M>(h: Html.H<M>, { messages }: Wording, status: CampaignStatus) =>
  Status(h, campaignMoods[status], messages.vocabulary.campaignStatus[status]);

const receiptMoods: Readonly<Record<ReceiptState, Mood>> = {
  waiting: "quiet",
  ordered: "quiet",
  sent: "good",
  returned: "bad",
  failed: "bad",
  skipped: "quiet",
};

export const ReceiptBadge = <M>(h: Html.H<M>, { campaigns }: StaffTexts, state: ReceiptState) =>
  Status(h, receiptMoods[state], campaigns.receipts[state]);
