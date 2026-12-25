/** The statuses of tickets and of projects, each kind in a list of its own. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";
import { Head } from "#components/Record";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ProjectStatuses } from "../projects/ProjectStatuses.ts";
import { TicketStatuses } from "./TicketStatuses.ts";

export const Statuses = Html.component({
  name: "Statuses",
  props: Schema.Struct({ route: StaffRoute.subset(["Statuses"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts, visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, visit } = h.reads;
    const { props } = h;
    return Page(h, {
      props: { title: texts.titles.Statuses },
      view: (page) =>
        h.section.class("stack stack-l").children(
          Head(h, { title: page.title(h.h1) }),
          TicketStatuses(h, { props }),
          // Nobody sees projects while the operator does without them.
          visit.site.projects && ProjectStatuses(h, { props }),
        ),
    });
  },
});
