import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { GetBegun } from "#entrance/Begun";
import { PasswordStep } from "#entrance/PasswordStep";
import { SecondStep } from "#entrance/SecondStep";

import { Elsewhere } from "../../Elsewhere.ts";
import { CustomerRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

const Message = UiSchema.TaggedEnum({ Entered: {}, CodeWanted: {} });

const { SignInCode } = Router.navigable(CustomerRoute);

/** Where they wanted to go. */
const onward = (next: string | undefined): string => within(next, CustomerRoute.Home.href());

export const SignIn = Html.component({
  name: "SignInPage",
  props: Schema.Struct({ route: CustomerRoute.subset(["SignIn"]) }),
  model: Schema.Null,
  message: Message,
  reads: { visit: Visit, words: Words },
  queries: { begun: { query: GetBegun, args: () => ({ params: { realm: "customer" } as const }) } },
})
  .make({
    init: () => null,
    update: {
      Entered: ($) => $.run(Leave.make({ to: onward($.props.route.search.next) }).pipe(Command.asNoop)),
      CodeWanted: ($) => $.run(SignInCode.push({ search: $.props.route.search }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { visit, words } = h.reads;
      const { search } = h.props.route;
      const { second, signIn } = words.messages.entrance;
      const { begun } = h.queries;
      const isAsked = Option.exists(AsyncResult.value(begun), ({ _tag }) => _tag === "SecondStep");
      const props = { realm: "customer", back: null } as const;
      return Page(h, {
        props: { title: isAsked ? second.title : signIn.title },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, begun, (now) =>
              now._tag === "SecondStep"
                ? SecondStep(h, {
                    props: { ...props, asked: now, lost: CustomerRoute.Recover.href({ search }) },
                    onEmit: { Entered: () => Message.Entered() },
                  })
                : h.div.class("stack").children(
                    PasswordStep(h, {
                      props,
                      onEmit: { Entered: () => Message.Entered(), CodeWanted: () => Message.CodeWanted() },
                    }),
                    Array.isReadonlyArrayNonEmpty(visit.site.signInWith) &&
                      Elsewhere(h, { props: { next: onward(search.next) } }),
                    h.p
                      .class("row-apart")
                      .children(
                        h.a
                          .attr("href", CustomerRoute.SignInCode.href({ search: { ...search, for: "password" } }))
                          .children(signIn.reset),
                        visit.site.registration !== "closed" &&
                          h.a.attr("href", CustomerRoute.Register.href({ search })).children(signIn.register),
                      ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetBegun.layer));
