/** What became of what a credit note took back, and whether what a debit note added is paid. */
import type { Html } from "effect/ui/html";

import { Status } from "#components/Show";
import { InvoiceBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { OwnCorrectionEntry } from "#domain/Corrections";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

export const CorrectionState = <M>(
  h: Html.H<M>,
  words: Wording,
  { billing: { corrections: own } }: CustomerTexts,
  { destination, invoice }: Pick<OwnCorrectionEntry, "destination" | "invoice">,
) =>
  destination !== null
    ? Status(h, "good", own.states[destination._tag])
    : invoice === null
      ? null
      : InvoiceBadge(h, words, invoice.status);
