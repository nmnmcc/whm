import { Schema } from "effect";
import { Html } from "effect/ui/html";

import * as Entrance from "#entrance/ChoosePassword";
import { StaffRoute } from "#staff/routes";

import { CustomerRoute } from "../../routes.ts";

/** Staff choose their passwords here as well. Their links are no different. */
export const ChoosePassword = Html.component({
  name: "ChoosePasswordPage",
  props: Schema.Struct({ route: CustomerRoute.subset(["ChoosePassword"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Entrance.ChoosePassword(h, {
      props: {
        token: h.props.route.params.token,
        signIn: { customer: CustomerRoute.SignIn.href(), staff: StaffRoute.SignIn.href() },
      },
    }),
});
