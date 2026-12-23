import { Array, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Leave, within } from "#components/Leave";
import * as Entrance from "#entrance/SignIn";

import { Elsewhere } from "../../Elsewhere.ts";
import { CustomerRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

const Message = UiSchema.TaggedEnum({ Entered: {} });

/** Where they wanted to go. */
const onward = (next: string | undefined): string => within(next, CustomerRoute.Home.href());

export const SignIn = Html.component({
  name: "SignInPage",
  props: Schema.Struct({ route: CustomerRoute.subset(["SignIn"]) }),
  model: Schema.Null,
  message: Message,
  reads: { visit: Visit },
}).make({
  init: () => null,
  update: { Entered: ($) => $.run(Leave.make({ to: onward($.props.route.search.next) }).pipe(Command.asNoop)) },
  view: (h) => {
    const { next } = h.props.route.search;
    return h.div.class("stack").children(
      Entrance.SignIn(h, {
        props: {
          realm: "customer",
          back: null,
          forgotten: CustomerRoute.ForgotPassword.href(),
          register:
            h.reads.visit.site.registration === "closed"
              ? null
              : CustomerRoute.Register.href({ search: next === undefined ? {} : { next } }),
        },
        onEmit: { Entered: () => Message.Entered() },
      }),
      Array.isReadonlyArrayNonEmpty(h.reads.visit.site.signInWith) &&
        h.div.class("entrance").children(Elsewhere(h, { props: { next: onward(next) } })),
    );
  },
});
