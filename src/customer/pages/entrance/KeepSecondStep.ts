/** Where the mail leads that says that staff take the second step of somebody away. Here they keep it. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";

import { CustomerRoute } from "../../routes.ts";

class GetKeepLink extends UiHttpApi.QueryService<GetKeepLink>()("customer/GetKeepLink", {
  ...shared,
  group: "entrance",
  endpoint: "keepLink",
  staleTime: "Infinity",
}) {}

class Keep extends UiHttpApi.CommandService<Keep>()("customer/KeepByLink", {
  ...shared,
  group: "entrance",
  endpoint: "keepSecondStep",
}) {}

/** Programs that look at every link in a mail must not decide anything, so a button does it. */
const KeepButton = Action.make("KeepButton", Schema.String, {
  command: Keep,
  args: (token) => ({ payload: { token: Redacted.make(token) } }),
});

const Message = UiSchema.TaggedEnum({ Kept: {} });

export const KeepSecondStep = Html.component({
  name: "KeepSecondStep",
  props: Schema.Struct({ route: CustomerRoute.subset(["KeepSecondStep"]) }),
  model: Schema.Struct({ isKept: Schema.Boolean }),
  message: Message,
  reads: { words: Words },
  queries: {
    link: {
      query: GetKeepLink,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => ({ isKept: false }),
    update: { Kept: () => ({ isKept: true }) },
    view: (h, { isKept }) => {
      const { words } = h.reads;
      const { common, entrance, rule } = words.messages;
      const { recover: own, second, signIn } = entrance;
      const { token } = h.props.route.params;
      return Page(h, {
        props: { title: second.title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            isKept
              ? h.div.class("stack").children(
                  h.p.class("notice notice-good").attr("role", "status").children(own.kept),
                  // Whoever pretended to be them knew the password.
                  LinkButton(h, {
                    label: signIn.reset,
                    look: "main",
                    href: CustomerRoute.SignInCode.href({ search: { for: "password" } }),
                  }),
                )
              : Loaded(h, words, h.queries.link, (link) =>
                  link === null
                    ? h.div
                        .class("stack")
                        .children(
                          h.p.class("notice notice-bad").children(rule.link_expired),
                          LinkButton(h, { label: common.signIn, look: "main", href: CustomerRoute.SignIn.href() }),
                        )
                    : h.div.class("stack").children(
                        Facts(h, [
                          [signIn.email, link.email],
                          [own.ends, Moment(h, words, link.endsAt)],
                        ]),
                        KeepButton(h, {
                          props: { subject: token, label: own.keep, look: "main" },
                          onEmit: { Done: () => Message.Kept() },
                        }),
                      ),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetKeepLink.layer, Keep.layer]));
