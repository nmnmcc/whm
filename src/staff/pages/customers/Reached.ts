/** Who would get a mail, said while one chooses. */
import { Icon } from "@nmnmcc/material/Icon";
import { Option, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { Meant } from "#domain/Mailings";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class CountMailing extends UiHttpApi.QueryService<CountMailing>()("staff/CountMailing", {
  ...queries,
  group: "mailings",
  endpoint: "count",
}) {}

/** The page with it provides this. */
export const countLayer = CountMailing.layer;

export const Reached = Html.component({
  name: "Reached",
  /** Nothing until one has chosen whom it is for. */
  props: Schema.Struct({ meant: Schema.Option(Meant) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    reach: {
      query: CountMailing,
      args: ({ props: { meant } }) => Option.getOrUndefined(Option.map(meant, (payload) => ({ payload }))),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    const { mailing: own } = texts.customers;
    const { count, list } = words.format;
    return h.div
      .attr("role", "status")
      .children(
        Option.isNone(h.props.meant)
          ? h.p.class("notice").children(Icon(h, "group"), h.span(own.nobodyYet))
          : Loaded(h, words, h.queries.reach, ({ customers, names }) =>
              customers === 0
                ? h.p.class("notice notice-warn").children(Icon(h, "info"), h.span(own.nobody))
                : h.p
                    .class("notice")
                    .children(
                      Icon(h, "group"),
                      h.span(
                        h.strong(own.reach(count(customers))),
                        " ",
                        customers > names.length ? own.amongThem(list(names)) : list(names),
                      ),
                    ),
            ),
      );
  },
});
