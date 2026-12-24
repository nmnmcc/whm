/** Where a mail leads that has a link to the new password of a service. The link shows it once, and only when asked to. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import * as Revealed from "#components/Revealed";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetPasswordLink extends UiHttpApi.QueryService<GetPasswordLink>()("customer/GetPasswordLink", {
  ...queries,
  group: "passwordLinks",
  endpoint: "view",
}) {}
class FollowPasswordLink extends UiHttpApi.CommandService<FollowPasswordLink>()("customer/FollowPasswordLink", {
  ...commands,
  group: "passwordLinks",
  endpoint: "follow",
  // The link does not work again, and the password is still to be read.
  invalidates: () => [],
}) {}

const Password = Revealed.make("PasswordOfService", Schema.String, {
  command: FollowPasswordLink,
  args: (token) => ({ payload: { token: Redacted.make(token) } }),
  secretOf: ({ password }) => password,
});

export const ServicePassword = Html.component({
  name: "ServicePassword",
  props: Schema.Struct({ route: CustomerRoute.subset(["ServicePassword"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    link: {
      query: GetPasswordLink,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages, translate } = words;
      const own = texts.entrance.servicePassword;
      const { service: access } = texts.services;
      const copied = (text: string) => (text === "" ? null : Copyable(h, { props: { text } }));
      return Page(h, {
        props: { title: texts.titles.ServicePassword, isPrivate: true },
        view: (page) =>
          h.section.class("entrance stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.link, (link) => {
              if (link === null) return h.p.class("notice notice-bad").children(messages.rule.link_expired);
              const { hostname, service, until, username } = link;
              return h.div.class("stack").children(
                Facts(h, [
                  [translate(service.product), service.domain === null ? null : format.host(service.domain)],
                  [access.server, hostname === null ? null : copied(format.host(hostname))],
                  [access.username, copied(username)],
                ]),
                Password(h, {
                  props: {
                    id: h.props.route.params.token,
                    label: own.show,
                    look: "main",
                    hint: own.once(format.instant(until)),
                  },
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetPasswordLink.layer, FollowPasswordLink.layer]));
