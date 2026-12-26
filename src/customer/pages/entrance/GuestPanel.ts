/** Where somebody gets into the control panel of a website of a customer who has sent them a link for that. */
import { Array, Redacted, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Entrances } from "../services/Entrances.ts";
import { OpenPanel } from "../services/OpenPanel.ts";

class GetPass extends UiHttpApi.QueryService<GetPass>()("customer/GetPass", {
  ...queries,
  group: "passes",
  endpoint: "view",
}) {}

export const GuestPanel = Html.component({
  name: "GuestPanel",
  props: Schema.Struct({ route: CustomerRoute.subset(["GuestPanel"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    pass: {
      query: GetPass,
      args: ({ props: { route } }) => ({ params: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages, translate } = words;
      const { token } = h.props.route.params;
      const entrance = { token };
      return Page(h, {
        props: { title: texts.titles.GuestPanel, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.pass, (pass) => {
              if (pass === null) return h.p.class("notice notice-bad").children(messages.rule.link_expired);
              const { customer, service, shortcuts, until } = pass;
              return h.div.class("stack").children(
                Facts(h, [
                  [translate(service.product), service.domain === null ? null : format.host(service.domain)],
                  [texts.billing.share.customer, customer],
                  [messages.common.spans.until, Moment(h, words, until)],
                ]),
                h.div.children(
                  OpenPanel(h, { props: { entrance, to: null, label: texts.services.panel.open, look: "main" } }),
                ),
                Array.isReadonlyArrayNonEmpty(shortcuts) && Entrances(h, { props: { entrance, shortcuts } }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(GetPass.layer));
