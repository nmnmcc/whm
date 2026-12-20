import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { within } from "#components/Leave";
import * as Entrance from "#entrance/SignIn";

import { CustomerRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

export const SignIn = Html.component({
  name: "SignInPage",
  props: Schema.Struct({ route: CustomerRoute.subset(["SignIn"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { next } = h.props.route.search;
    return Entrance.SignIn(h, {
      props: {
        realm: "customer",
        next: within(next, CustomerRoute.Home.href()),
        forgotten: CustomerRoute.ForgotPassword.href(),
        register:
          h.reads.visit.site.registration === "closed"
            ? null
            : CustomerRoute.Register.href({ search: next === undefined ? {} : { next } }),
      },
    });
  },
});
