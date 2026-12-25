/**
 * Where the link leads that was sent to an address: whoever signs in shows that it is theirs, or has it from now on. Only
 * they come here, as others may have signed up with the address, or have mistyped it.
 */
import { Array, Option, Redacted, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Effects } from "#components/Effects";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import type { AddressProof } from "#domain/Credentials";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetVerificationLink extends UiHttpApi.QueryService<GetVerificationLink>()("customer/GetVerificationLink", {
  ...queries,
  group: "self",
  endpoint: "verificationLink",
  staleTime: "Infinity",
}) {}

class Verify extends UiHttpApi.CommandService<Verify>()("customer/Verify", {
  ...commands,
  group: "self",
  endpoint: "verifyEmail",
  // The link is used up, while the page still says what it has done.
  invalidates: () => [],
}) {}

/** Programs that look at every link in a mail must not confirm anything, so a button does it. */
const VerifyButton = Action.make("VerifyButton", Schema.String, {
  command: Verify,
  args: (token) => ({ payload: { token: Redacted.make(token) } }),
});

const Message = UiSchema.TaggedEnum({ Verified: {} });

const isMove = ({ from, to }: AddressProof): boolean => from !== to;

export const VerifyEmail = Html.component({
  name: "VerifyEmail",
  props: Schema.Struct({ route: CustomerRoute.subset(["VerifyEmail"]) }),
  model: Schema.Struct({ isDone: Schema.Boolean }),
  message: Message,
  reads: { texts: Texts, words: Words },
  queries: {
    link: {
      query: GetVerificationLink,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => ({ isDone: false }),
    update: { Verified: () => ({ isDone: true }) },
    view: (h, { isDone }) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { entrance, titles } = texts;
      const own = entrance.verify;
      const { token } = h.props.route.params;
      const toSecurity = CustomerRoute.Security.href();
      const known = Option.flatMap(AsyncResult.value(h.queries.link), Option.fromNullOr);

      const button = (label: string) =>
        VerifyButton(h, {
          props: { subject: token, label, look: "main" },
          onEmit: { Done: () => Message.Verified() },
        });

      const asked = (link: AddressProof) =>
        isMove(link)
          ? h.div.class("stack").children(
              Facts(h, [
                [own.old, link.from],
                [own.next, h.strong(link.to)],
                [own.account, Array.join(link.accounts, ", ")],
              ]),
              link.returnableUntil !== null &&
                Effects(h, words, [
                  { icon: "mail", name: own.mail, end: link.from },
                  { icon: "undo", name: own.returnable, end: format.day(format.dayOf(link.returnableUntil)) },
                ]),
              button(own.replace),
              LinkButton(h, { label: messages.common.cancel, href: toSecurity }),
            )
          : h.div.class("stack").children(Facts(h, [[messages.entrance.signIn.email, link.to]]), button(own.confirm));

      return Page(h, {
        props: { title: Option.exists(known, isMove) ? own.change : titles.VerifyEmail, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.link, (link) =>
              link === null
                ? h.div
                    .class("stack")
                    .children(
                      h.p.class("notice notice-bad").children(messages.rule.link_expired),
                      LinkButton(h, { label: titles.Security, look: "main", href: toSecurity }),
                    )
                : isDone
                  ? h.div.class("stack").children(
                      h.p
                        .class("notice notice-good")
                        .attr("role", "status")
                        .children(isMove(link) ? own.replaced : own.done),
                      LinkButton(h, { label: titles.Home, look: "main", href: CustomerRoute.Home.href() }),
                    )
                  : asked(link),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetVerificationLink.layer, Verify.layer]));
