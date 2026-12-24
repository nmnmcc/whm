/** What became of a quote. As long as it is open, it is up to the customer, or the time for that is over. */
import type { Html } from "effect/ui/html";

import { Status } from "#components/Show";
import { QuoteBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { OwnQuoteState, QuoteEntry } from "#domain/Quotes";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

/** What the states are called by which the list can be narrowed down. */
export const quoteStateName = (
  { messages: { vocabulary } }: Pick<Wording, "messages">,
  { billing: { quotes } }: CustomerTexts,
  state: OwnQuoteState,
): string => (state === "open" ? quotes.waiting : state === "expired" ? quotes.ended : vocabulary.quoteStage[state]);

export const QuoteState = <M>(
  h: Html.H<M>,
  words: Wording,
  { billing: { quotes } }: CustomerTexts,
  { isExpired, stage }: Pick<QuoteEntry, "isExpired" | "stage">,
) =>
  stage !== "delivered"
    ? QuoteBadge(h, words, stage)
    : isExpired
      ? Status(h, "quiet", quotes.ended)
      : Status(h, "info", quotes.waiting);
