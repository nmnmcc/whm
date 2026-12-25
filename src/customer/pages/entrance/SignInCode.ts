/** Where somebody goes on with a code from a mail: to sign in without the password, or to choose a new one. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import type { BegunSignIn } from "#domain/Credentials";
import { GetBegun } from "#entrance/Begun";
import { Steps, titleOf } from "#entrance/Steps";

import { CustomerRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

const Message = UiSchema.TaggedEnum({ Entered: {} });

const nothing: BegunSignIn = { _tag: "Nothing" };

export const SignInCode = Html.component({
  name: "SignInCode",
  props: Schema.Struct({ route: CustomerRoute.subset(["SignInCode"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, visit: Visit },
  queries: { begun: { query: GetBegun, args: () => ({ params: { realm: "customer" } as const }) } },
})
  .make({
    init: () => null,
    update: {
      Entered: ($) =>
        $.run(Leave.make({ to: within($.props.route.search.next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { visit, words } = h.reads;
      const { for: purpose = "sign_in", ...search } = h.props.route.search;
      const { begun } = h.queries;
      return Page(h, {
        props: {
          title: titleOf(
            words,
            Option.getOrElse(AsyncResult.value(begun), () => nothing),
            purpose,
          ),
        },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, begun, (now) =>
              Steps(h, now, {
                purpose,
                email: "",
                back: null,
                lost: CustomerRoute.Recover.href({ search }),
                company: visit.site.companyName,
                entered: Message.Entered(),
              }),
            ),
            h.p(
              h.a
                .attr("href", CustomerRoute.SignIn.href({ search }))
                .children(words.messages.entrance.signIn.withPassword),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetBegun.layer));
