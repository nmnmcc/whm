/** Where the link from a mail leads with which someone chooses a password. Staff choose theirs here as well. */
import { Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { ResetAnswer } from "#domain/Credentials";
import { NewPassword } from "#entrance/NewPassword";
import { StaffRoute } from "#staff/routes";

import { CustomerRoute } from "../../routes.ts";

class GetChoice extends UiHttpApi.QueryService<GetChoice>()("customer/GetChoice", {
  ...shared,
  group: "entrance",
  endpoint: "passwordLink",
  staleTime: "Infinity",
}) {}

const Message = UiSchema.TaggedEnum({ Chosen: { result: Schema.toType(ResetAnswer) } });

/** Where each side goes on: with its first page, or with the second step. */
const home = { customer: CustomerRoute.Home.href(), staff: StaffRoute.Queue.href() };
const door = { customer: CustomerRoute.SignIn.href(), staff: StaffRoute.SignIn.href() };

export const ChoosePassword = Html.component({
  name: "ChoosePasswordPage",
  props: Schema.Struct({ route: CustomerRoute.subset(["ChoosePassword"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words },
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
      Chosen: ($, { result: { answer, realm } }) =>
        $.run(Leave.make({ to: (answer._tag === "Entered" ? home : door)[realm] }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { words } = h.reads;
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
                    props: { choice, token: Redacted.make(h.props.route.params.token), back: null },
                    onEmit: { Chosen: (chosen) => Message.Chosen(chosen) },
                  }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetChoice.layer));
