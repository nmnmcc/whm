/** Why something that wsctl does by itself has not worked. */
import type { Html } from "effect/ui/html";

import { Unfold } from "#components/Unfold";
import type { Wording } from "#components/Words";
import { Trouble } from "#domain/Job";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const TroubleText = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  trouble: Trouble,
) =>
  Trouble.match(trouble, {
    Rule: ({ detail, rule }) =>
      h.div(words.messages.rule[rule], detail !== null && h.div.class("written small").children(detail)),
    Elsewhere: ({ detail }) => h.div.class("written").children(detail),
    Fault: ({ detail }) => Unfold(h, texts.logs.failures.fault, h.pre.class("small").children(detail)),
  });
