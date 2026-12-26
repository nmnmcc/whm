/** Who would get a mail in the days ahead, as a form says it now. */
import { Array, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Day } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { daysAhead, Outlook, type PlannedMail } from "#domain/FollowUps";

import { queries } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

export class LookAhead extends UiHttpApi.QueryService<LookAhead>()("staff/LookAheadForFollowUp", {
  ...queries,
  group: "followUps",
  endpoint: "outlook",
}) {}

/** So many show whether the conditions say what was meant. */
const shown = 8;

export const FollowUpOutlook = Html.component({
  name: "FollowUpOutlook",
  props: Outlook,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { plan: { query: LookAhead, args: ({ props }) => ({ payload: props }), debounce: "400 millis" } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, visit, words } = h.reads;
    const { campaigns, titles } = texts;
    const own = campaigns.followUps;
    const { format } = words;
    return Part(
      h,
      { title: own.ahead(format.count(daysAhead)) },
      Loaded(h, words, h.queries.plan, ({ mails, number }) =>
        h.div.class("stack").children(
          Table(h, words, {
            rows: Array.take(mails, shown),
            key: ({ event }) => event,
            empty: { text: campaigns.nobody, add: null },
            columns: [
              { name: campaigns.customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
              ...(Array.some(mails, ({ service }) => service !== null)
                ? [
                    {
                      name: titles.Service,
                      cell: ({ service }: PlannedMail) =>
                        service === null ? null : ServiceLink(h, words, visit, service),
                    },
                  ]
                : []),
              { name: own.day, isShort: true, cell: ({ on }) => Day(h, words, on) },
            ],
          }),
          number > shown && h.p.class("faint").children(own.further(format.count(number - shown))),
        ),
      ),
    );
  },
});
