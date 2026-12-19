import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { within } from "#components/Leave";
import * as Entrance from "#entrance/SignIn";

import { StaffRoute } from "../../routes.ts";

export const SignIn = Html.component({
  name: "SignInPage",
  props: Schema.Struct({ route: StaffRoute.subset(["SignIn"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { next } = h.props.route.search;
    return Entrance.SignIn(h, {
      props: {
        realm: "staff",
        next: within(next, StaffRoute.Overview.href()),
        forgotten: StaffRoute.ForgotPassword.href(),
        register: null,
      },
    });
  },
});
