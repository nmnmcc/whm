/** Where a link leads with which a program of the operator signs someone in. */
import { Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { explain, Failure } from "#components/Failure";
import { Leave, within } from "#components/Leave";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ComeIn extends UiHttpApi.CommandService<ComeIn>()("customer/ComeIn", {
  ...shared,
  group: "entrance",
  endpoint: "enter",
  // The page goes away.
  invalidates: () => [],
}) {}

const Message = UiSchema.TaggedEnum({ Entered: {}, Refused: { failure: Failure } });

export const Enter = Html.component({
  name: "Enter",
  props: Schema.Struct({ route: CustomerRoute.subset(["Enter"]) }),
  model: Schema.Struct({ failure: Schema.NullOr(Failure) }),
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    // Programs that only look at the link run no scripts, so it still works for the person.
    init: ($) =>
      $.set({ failure: null }).run(
        ComeIn.make({ payload: { token: Redacted.make($.props.route.params.token) } }).pipe(
          Command.match({
            onSuccess: () => Message.Entered(),
            onFailure: (failure) => Message.Refused({ failure }),
          }),
        ),
      ),
    update: {
      Entered: ($) =>
        $.run(Leave.make({ to: within($.props.route.search.next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
      Refused: ($, { failure }) => $.set({ failure }),
    },
    view: (h, { failure }) => {
      const { texts, words } = h.reads;
      const { next } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.Enter, isPrivate: true },
        view: (page) =>
          h.section
            .class("entrance stack")
            .children(
              page.title(h.h1),
              failure === null
                ? h.p.class("loading").attr("role", "status").children(words.messages.common.loading)
                : h.div
                    .class("stack")
                    .children(
                      h.p.class("notice notice-bad").attr("role", "alert").children(explain(failure, words)),
                      h.p(
                        h.a
                          .attr("href", CustomerRoute.SignIn.href({ search: next === undefined ? {} : { next } }))
                          .children(texts.titles.SignIn),
                      ),
                    ),
            ),
      });
    },
  })
  .pipe(Component.provide(ComeIn.layer));
