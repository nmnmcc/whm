/** Where the link leads that was sent to somebody who wants mails about the network without having an account. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Page } from "#components/Page";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ConfirmFollower extends UiHttpApi.CommandService<ConfirmFollower>()("customer/ConfirmFollower", {
  ...commands,
  group: "news",
  endpoint: "confirmFollowing",
}) {}

/** Programs that look at every link in a mail must not change anything, so a button does it. */
const ConfirmButton = Action.make("ConfirmFollowerButton", Schema.String, {
  command: ConfirmFollower,
  args: (token) => ({ payload: { token: Redacted.make(token) } }),
});

const Message = UiSchema.TaggedEnum({ Confirmed: {} });

export const ConfirmFollowing = Html.component({
  name: "ConfirmFollowing",
  props: Schema.Struct({ route: CustomerRoute.subset(["ConfirmFollowing"]) }),
  model: Schema.Struct({ isDone: Schema.Boolean }),
  message: Message,
  reads: { texts: Texts },
})
  .make({
    init: () => ({ isDone: false }),
    update: { Confirmed: () => ({ isDone: true }) },
    view: (h, { isDone }) => {
      const { content, titles } = h.reads.texts;
      const { follow: own } = content.status;
      return Page(h, {
        props: { title: titles.ConfirmFollowing, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            isDone
              ? h.p.class("notice notice-good").attr("role", "status").children(own.followed)
              : h.div.class("stack").children(
                  h.p(own.intro),
                  ConfirmButton(h, {
                    props: { subject: h.props.route.params.token, label: own.subscribe, look: "main" },
                    onEmit: { Done: () => Message.Confirmed() },
                  }),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide(ConfirmFollower.layer));
