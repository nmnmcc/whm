import { Array, Schema } from "effect";
import { Html } from "effect/ui/html";

import { within } from "#components/Leave";
import * as Entrance from "#entrance/SignIn";

import { Elsewhere } from "../../Elsewhere.ts";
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
    const onward = within(next, CustomerRoute.Home.href());
    return h.div.class("stack").children(
      Entrance.SignIn(h, {
        props: {
          realm: "customer",
          next: onward,
          forgotten: CustomerRoute.ForgotPassword.href(),
          register:
            h.reads.visit.site.registration === "closed"
              ? null
              : CustomerRoute.Register.href({ search: next === undefined ? {} : { next } }),
        },
      }),
      Array.isReadonlyArrayNonEmpty(h.reads.visit.site.signInWith) &&
        h.div.class("entrance").children(Elsewhere(h, { props: { next: onward } })),
    );
  },
});
