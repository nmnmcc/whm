/** At the end of a page about one thing: the way to a message about it. Who may not write to the operator does not see it. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { mayAccess } from "#domain/Access";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

export const Ask = Html.component({
  name: "Ask",
  props: Schema.Struct({
    /** What the message says before anything is written. */
    about: CustomerRoute.cases.NewTicket.fields.search,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts, visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const {
      texts: { support, titles },
      visit: { session },
    } = h.reads;
    return session === null || !mayAccess(session, "support")
      ? h.span.attr("hidden", "")
      : h.p
          .class("row")
          .children(
            support.question.ask,
            h.a.attr("href", CustomerRoute.NewTicket.href({ search: h.props.about })).children(titles.NewTicket),
          );
  },
});
