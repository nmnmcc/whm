/**
 * Where the link leads that goes to the address with which somebody signed in before. Whoever did not change it takes it
 * back here, and goes on to a new password.
 */
import { Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Effects } from "#components/Effects";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetReturnLink extends UiHttpApi.QueryService<GetReturnLink>()("customer/GetReturnLink", {
  ...shared,
  group: "entrance",
  endpoint: "returnLink",
  staleTime: "Infinity",
}) {}

class Restore extends UiHttpApi.CommandService<Restore>()("customer/RestoreEmail", {
  ...shared,
  group: "entrance",
  endpoint: "restoreEmail",
  // The page goes away.
  invalidates: () => [],
}) {}

/** Programs that look at every link in a mail must not change anything, so a button does it. */
const RestoreButton = Action.make("RestoreButton", Schema.String, {
  command: Restore,
  args: (token) => ({ payload: { token: Redacted.make(token) } }),
});

const Message = UiSchema.TaggedEnum({ Restored: {} });

export const RestoreEmail = Html.component({
  name: "RestoreEmail",
  props: Schema.Struct({ route: CustomerRoute.subset(["RestoreEmail"]) }),
  model: Schema.Null,
  message: Message,
  reads: { texts: Texts, words: Words },
  queries: {
    link: {
      query: GetReturnLink,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Restored: ($) =>
        $.run(Leave.make({ to: CustomerRoute.SignInCode.href({ search: { for: "password" } }) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, rule } = words.messages;
      const { entrance, titles } = texts;
      const own = entrance.restore;
      return Page(h, {
        props: { title: titles.RestoreEmail, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.link, (link) =>
              link === null
                ? h.div
                    .class("stack")
                    .children(
                      h.p.class("notice notice-bad").children(rule.link_expired),
                      LinkButton(h, { label: common.signIn, look: "main", href: CustomerRoute.SignIn.href() }),
                    )
                : h.div.class("stack").children(
                    Facts(h, [
                      [own.current, link.current],
                      [own.email, h.strong(link.email)],
                      [entrance.verify.returnable, Moment(h, words, link.until)],
                    ]),
                    Effects(h, words, [
                      { icon: "logout", name: own.devices, end: own.signedOut },
                      { icon: "lock", name: own.password, end: own.anew },
                      { icon: "key", name: own.added, end: own.removed },
                    ]),
                    RestoreButton(h, {
                      props: { subject: h.props.route.params.token, label: own.confirm, look: "main" },
                      onEmit: { Done: () => Message.Restored() },
                    }),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetReturnLink.layer, Restore.layer]));
