/** What became of a quote. As long as it is open, it is up to the customer, or the time for that is over. */
import type { Html } from "effect/ui/html";

import { Status } from "#components/Show";
import { QuoteBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { QuoteEntry } from "#domain/Quotes";

export const QuoteState = <M>(
  h: Html.H<M>,
  words: Wording,
  own: { readonly ended: string; readonly waiting: string },
  { isExpired, stage }: Pick<QuoteEntry, "isExpired" | "stage">,
) =>
  stage !== "delivered"
    ? QuoteBadge(h, words, stage)
    : isExpired
      ? Status(h, "quiet", own.ended)
      : Status(h, "warn", own.waiting);
