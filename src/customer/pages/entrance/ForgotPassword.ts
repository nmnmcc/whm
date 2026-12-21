import { Schema } from "effect";
import { Html } from "effect/ui/html";

import * as Entrance from "#entrance/ForgotPassword";

import { CustomerRoute } from "../../routes.ts";

export const ForgotPassword = Html.component({
  name: "ForgotPasswordPage",
  props: Schema.Struct({ route: CustomerRoute.subset(["ForgotPassword"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Entrance.ForgotPassword(h, { props: { realm: "customer", signIn: CustomerRoute.SignIn.href(), isOpen: true } }),
});
