import { Schema } from "effect";
import { Html } from "effect/ui/html";

import * as Entrance from "#entrance/ForgotPassword";

import { StaffRoute } from "../../routes.ts";

export const ForgotPassword = Html.component({
  name: "ForgotPasswordPage",
  props: Schema.Struct({ route: StaffRoute.subset(["ForgotPassword"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => Entrance.ForgotPassword(h, { props: { realm: "staff", signIn: StaffRoute.SignIn.href() } }),
});
