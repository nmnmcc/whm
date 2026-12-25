/** Where the link from a mail leads with which a customer chooses a password. */
import { Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { SignInAnswer } from "#domain/Credentials";
import { NewPassword } from "#entrance/NewPassword";

import { CustomerRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

class GetChoice extends UiHttpApi.QueryService<GetChoice>()("customer/GetChoice", {
  ...shared,
  group: "entrance",
  endpoint: "passwordLink",
  staleTime: "Infinity",
}) {}

const Message = UiSchema.TaggedEnum({ Chosen: { answer: Schema.toType(SignInAnswer) } });

export const ChoosePassword = Html.component({
  name: "ChoosePasswordPage",
  props: Schema.Struct({ route: CustomerRoute.subset(["ChoosePassword"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, visit: Visit },
  queries: {
    choice: {
      query: GetChoice,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => null,
    update: {
      // They are in, or go on with the second step.
      Chosen: ($, { answer }) => {
        const next = answer._tag === "Entered" ? CustomerRoute.Home : CustomerRoute.SignIn;
        return $.run(Leave.make({ to: next.href() }).pipe(Command.asNoop));
      },
    },
    view: (h) => {
      const { visit, words } = h.reads;
      return Page(h, {
        props: { title: words.messages.entrance.choose.title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.choice, (choice) =>
              choice === null
                ? h.div.class("stack").children(
                    h.p.class("notice notice-bad").children(words.messages.rule.link_expired),
                    LinkButton(h, {
                      label: words.messages.entrance.signIn.reset,
                      look: "main",
                      href: CustomerRoute.SignInCode.href({ search: { for: "password" } }),
                    }),
                  )
                : NewPassword(h, {
                    props: {
                      choice,
                      token: Redacted.make(h.props.route.params.token),
                      back: null,
                      company: visit.site.companyName,
                    },
                    onEmit: { Chosen: (chosen) => Message.Chosen(chosen) },
                  }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetChoice.layer));
