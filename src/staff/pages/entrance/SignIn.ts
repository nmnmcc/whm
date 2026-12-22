import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Leave, within } from "#components/Leave";
import * as Entrance from "#entrance/SignIn";

import { StaffRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

const Message = UiSchema.TaggedEnum({ Entered: {} });

export const SignIn = Html.component({
  name: "SignInPage",
  props: Schema.Struct({ route: StaffRoute.subset(["SignIn"]) }),
  model: Schema.Null,
  message: Message,
  reads: { visit: Visit },
}).make({
  init: () => null,
  update: {
    // They go on to where they wanted to go.
    Entered: ($) =>
      $.run(Leave.make({ to: within($.props.route.search.next, StaffRoute.Overview.href()) }).pipe(Command.asNoop)),
  },
  view: (h) =>
    Entrance.SignIn(h, {
      props: {
        realm: "staff",
        back: null,
        forgotten: h.reads.visit.site.staffReset ? StaffRoute.ForgotPassword.href() : null,
        register: null,
      },
      onEmit: { Entered: () => Message.Entered() },
    }),
});
