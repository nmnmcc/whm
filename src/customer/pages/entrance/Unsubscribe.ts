/** Where the link from a mail with news leads, for who wants no more of them. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Page } from "#components/Page";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class EndNews extends UiHttpApi.CommandService<EndNews>()("customer/EndNews", {
  ...commands,
  group: "news",
  endpoint: "unsubscribe",
}) {}

/** Programs that look at every link in a mail must not change anything, so a button does it. */
const UnsubscribeButton = Action.make("UnsubscribeButton", Schema.String, {
  command: EndNews,
  args: (token) => ({ params: { token: Redacted.make(token) } }),
});

const Message = UiSchema.TaggedEnum({ Ended: {} });

export const Unsubscribe = Html.component({
  name: "Unsubscribe",
  props: Schema.Struct({ route: CustomerRoute.subset(["Unsubscribe"]) }),
  model: Schema.Struct({ isDone: Schema.Boolean }),
  message: Message,
  reads: { texts: Texts },
})
  .make({
    init: () => ({ isDone: false }),
    update: { Ended: () => ({ isDone: true }) },
    view: (h, { isDone }) => {
      const { entrance, titles } = h.reads.texts;
      const texts = entrance.unsubscribe;
      return Page(h, {
        props: { title: titles.Unsubscribe, isPrivate: true },
        view: (page) =>
          h.section.class("entrance stack").children(
            page.title(h.h1),
            isDone
              ? h.p.class("notice notice-good").attr("role", "status").children(texts.done)
              : h.div.class("stack").children(
                  h.p(texts.intro),
                  UnsubscribeButton(h, {
                    props: { subject: h.props.route.params.token, label: texts.confirm, look: "primary" },
                    onEmit: { Done: () => Message.Ended() },
                  }),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide(EndNews.layer));
