/** Where another service sends back whoever signed in there: they go on, or are new here. */
import { Redacted, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { explain, Failure } from "#components/Failure";
import { Leave, within } from "#components/Leave";
import { Page } from "#components/Page";
import { failed, idle, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { ReturnAnswer } from "#domain/Identities";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class Arrive extends UiHttpApi.CommandService<Arrive>()("customer/Arrive", {
  ...commands,
  group: "elsewhere",
  endpoint: "arrive",
  // It leaves the page, or shows another part of it.
  invalidates: () => [],
}) {}

const Unknown = ReturnAnswer.cases.Unknown;

const { Checkout, SignIn } = Router.navigable(CustomerRoute);

const Message = UiSchema.TaggedEnum({
  Answered: { answer: Schema.toType(ReturnAnswer) },
  Failed: { failure: Failure },
});

export const SignInWith = Html.component({
  name: "SignInWith",
  props: Schema.Struct({ route: CustomerRoute.subset(["SignInWith"]) }),
  model: Schema.Struct({
    /** What they came back for, if they are new here. */
    unknown: Schema.NullOr(Schema.toType(Unknown)),
    /** How far it is with the code from the service. */
    progress: Submission,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: ($) => {
      const { params, search } = $.props.route;
      const start = { unknown: null, progress: pending };
      // Who said no at the service, or came here by hand, has nothing to show.
      return search.code === undefined || search.state === undefined
        ? { ...start, progress: idle }
        : $.set(start).run(
            Arrive.make({
              params,
              payload: { code: Redacted.make(search.code), state: search.state },
            }).pipe(
              Command.match({
                onSuccess: (answer) => Message.Answered({ answer }),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          );
    },
    update: {
      Answered: ($, { answer }) =>
        ReturnAnswer.match(answer, {
          Entered: ({ next }) =>
            $.run(Leave.make({ to: within(next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
          SecondStep: ({ next }) => $.run(SignIn.replace({ search: { next } }).pipe(Command.asNoop)),
          // Who orders makes the account with the order, so there is nothing to choose in between.
          Unknown: (unknown) =>
            unknown.next === CustomerRoute.Checkout.href() && $.reads.visit.site.registration !== "closed"
              ? $.run(Checkout.replace({ search: { with: "elsewhere" } }).pipe(Command.asNoop))
              : { unknown, progress: idle },
        }),
      Failed: ($, { failure }) => ({ ...$.model, progress: failed(failure) }),
    },
    view: (h, { progress, unknown }) => {
      const { texts, visit, words } = h.reads;
      const own = texts.entrance.elsewhere;
      const { search } = h.props.route;
      const again = h.p(h.a.attr("href", CustomerRoute.SignIn.href()).children(words.messages.common.signIn));

      const beginning = ({ next }: typeof Unknown.Type) =>
        h.div.class("stack").children(
          h.p(own.unknown),
          visit.site.registration !== "closed" &&
            h.p(
              LinkButton(h, {
                label: own.register,
                look: "main",
                href: CustomerRoute.Register.href({ search: { with: "elsewhere", next } }),
              }),
            ),
          h.p(own.connectLater),
          again,
        );

      const body =
        unknown !== null
          ? beginning(unknown)
          : progress._tag === "Pending"
            ? h.p.attr("role", "status").children(own.working)
            : h.div.class("stack").children(
                progress._tag === "Failed"
                  ? h.p.class("notice notice-bad").attr("role", "alert").children(explain(progress.failure, words))
                  : // Who comes back without having signed in reads it as the page, not as news.
                    h.p.class("notice notice-bad").children(own.cancelled),
                search.error !== undefined && h.p.class("small faint").children(search.error),
                again,
              );

      return Page(h, {
        props: { title: texts.titles.SignInWith },
        view: (page) => h.section.class("stack").children(page.title(h.h1), body),
      });
    },
  })
  .pipe(Component.provide(Arrive.layer));
