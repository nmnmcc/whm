import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { GetBegun } from "#entrance/Begun";
import { PasswordStep } from "#entrance/PasswordStep";
import { SecondStep } from "#entrance/SecondStep";

import { StaffRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

const Message = UiSchema.TaggedEnum({ Entered: {} });

export const SignIn = Html.component({
  name: "SignInPage",
  props: Schema.Struct({ route: StaffRoute.subset(["SignIn"]) }),
  model: Schema.Null,
  message: Message,
  reads: { visit: Visit, words: Words },
  queries: { begun: { query: GetBegun, args: () => ({ params: { realm: "staff" } as const }) } },
})
  .make({
    init: () => null,
    update: {
      // They go on to where they wanted to go.
      Entered: ($) =>
        $.run(Leave.make({ to: within($.props.route.search.next, StaffRoute.Queue.href()) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { visit, words } = h.reads;
      const { forgotten, second, signIn } = words.messages.entrance;
      const { begun } = h.queries;
      const isAsked = Option.exists(AsyncResult.value(begun), ({ _tag }) => _tag === "SecondStep");
      const props = { realm: "staff", back: null } as const;
      return Page(h, {
        props: { title: isAsked ? second.title : signIn.title },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p.class("whose").children(visit.site.companyName),
            Loaded(h, words, begun, (now) =>
              now._tag === "SecondStep"
                ? SecondStep(h, {
                    props: { ...props, asked: now, lost: StaffRoute.Recover.href({ search: h.props.route.search }) },
                    onEmit: { Entered: () => Message.Entered() },
                  })
                : h.div.class("stack").children(
                    PasswordStep(h, {
                      props,
                      // Their codes come from an authenticator only.
                      onEmit: { Entered: () => Message.Entered(), CodeWanted: () => undefined },
                    }),
                    h.p
                      .class("row-apart")
                      .children(
                        visit.site.staffReset &&
                          h.a
                            .attr("href", StaffRoute.Recover.href({ search: h.props.route.search }))
                            .children(forgotten.title),
                        h.a.attrs({ href: CustomerRoute.SignIn.href(), rel: "external" }).children(signIn.customers),
                      ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetBegun.layer));
