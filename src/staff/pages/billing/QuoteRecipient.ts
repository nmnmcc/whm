/** Whom a quote is for. Someone without an account has no page that their name could lead to. */
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import type { StaffQuoteEntry } from "#domain/Quotes";

import { CustomerLink } from "../../Links.ts";

export const QuoteRecipient = <M>(
  h: Html.H<M>,
  words: Wording,
  reader: Parameters<typeof CustomerLink>[2],
  recipient: StaffQuoteEntry["recipient"],
) => (recipient._tag === "Customer" ? CustomerLink(h, words, reader, recipient) : recipient.prospect.name);
