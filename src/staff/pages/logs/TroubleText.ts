/** Why something failed, as staff read it. */
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import { Trouble } from "#domain/Job";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const TroubleText = <M>(h: Html.H<M>, { messages }: Wording, { logs }: StaffTexts, trouble: Trouble) =>
  Trouble.match(trouble, {
    Rule: ({ detail, rule }) =>
      h.div(messages.rule[rule], detail !== null && h.div.class("written small").children(detail)),
    Elsewhere: ({ detail }) => h.div.class("written").children(detail),
    Fault: ({ detail }) => h.details(h.summary(logs.failures.fault), h.pre.class("small").children(detail)),
  });
