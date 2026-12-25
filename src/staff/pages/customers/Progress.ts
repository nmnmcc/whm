/** The states of a campaign and of its mails. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Icon } from "#components/Icon";
import { Status, type Mood } from "#components/Show";
import type { Wording } from "#components/Words";
import { type CampaignProgress, type CampaignStatus, type CampaignView, ReceiptState } from "#domain/Campaigns";
import * as Rate from "#domain/Rate";
import { Halt } from "#domain/Trouble";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { TroubleText } from "../logs/TroubleText.ts";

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

/** A failure limit as it is read, or that there is none. */
export const limitText = ({ format }: Wording, { campaigns: own }: StaffTexts, limit: number | null) =>
  limit === null ? own.noLimit : format.rate(Rate.Rate.make((limit * Rate.whole) / 100));

/** Why wsctl itself has stopped a campaign, and below it what the mail server said. */
export const Halted = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  halt: Halt,
  limit: CampaignView["failureLimit"],
) => {
  const { format } = words;
  return h.div.class("notice notice-bad").children(
    Icon(h, "info"),
    Halt.match(halt, {
      Failures: ({ detail, failed, of }) =>
        h.div(
          texts.campaigns.overLimit(format.number(failed), format.number(of), limitText(words, texts, limit)),
          h.div.class("written").children(detail),
        ),
      Trouble: ({ trouble }) => TroubleText(h, { texts, words }, trouble),
    }),
  );
};

/** So many can be told apart as squares. Of more there is a bar. */
const countable = 300;

/** How far a campaign is: a square for each customer, or a bar. The numbers stand beside it for everybody. */
export const Crowd = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { campaigns: own }: StaffTexts,
  progress: CampaignProgress,
) => {
  const all = Array.map(ReceiptState.literals, (state) => ({ state, number: progress[state] }));
  const sum = Array.reduce(all, 0, (total, { number }) => total + number);
  const label = format.list(
    Array.flatMap(all, ({ number, state }) =>
      number === 0 ? [] : [`${own.receipts[state]} ${format.number(number)}`],
    ),
  );
  return sum > countable
    ? h.progress.attrs({ max: `${sum}`, value: `${sum - progress.waiting}`, "aria-label": label })
    : h.div
        .class("crowd")
        .attrs({ role: "img", "aria-label": label })
        .children(
          // What has come to its end stands first, and what waits last.
          ...Array.flatMap(["sent", "returned", "failed", "skipped", "ordered", "waiting"] as const, (state) =>
            // `makeBy` makes one at least.
            progress[state] === 0
              ? []
              : Array.makeBy(progress[state], (index) => h.i.key(`${state} ${index}`).class(`crowd-${state}`)),
          ),
        );
};
