/** Where the link from a mail leads that shows that an address is someone's own. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class Verify extends UiHttpApi.CommandService<Verify>()("customer/Verify", {
  ...shared,
  group: "entrance",
  endpoint: "verifyEmail",
}) {}

/** Programs that look at every link in a mail must not confirm anything, so a button does it. */
const VerifyButton = Action.make("VerifyButton", Schema.String, {
  command: Verify,
  args: (token) => ({ payload: { token: Redacted.make(token) } }),
});

const Message = UiSchema.TaggedEnum({ Verified: {} });

export const VerifyEmail = Html.component({
  name: "VerifyEmail",
  props: Schema.Struct({ route: CustomerRoute.subset(["VerifyEmail"]) }),
  model: Schema.Struct({ isDone: Schema.Boolean }),
  message: Message,
  reads: { texts: Texts },
})
  .make({
    init: () => ({ isDone: false }),
    update: { Verified: () => ({ isDone: true }) },
    view: (h, { isDone }) => {
      const { entrance, titles } = h.reads.texts;
      const texts = entrance.verify;
      return Page(h, {
        props: { title: titles.VerifyEmail, isPrivate: true },
        view: (page) =>
          h.section.class("entrance stack").children(
            page.title(h.h1),
            isDone
              ? h.p.class("notice notice-good").attr("role", "status").children(texts.done)
              : h.div.class("stack").children(
                  h.p(texts.intro),
                  VerifyButton(h, {
                    props: { subject: h.props.route.params.token, label: texts.confirm, look: "primary" },
                    onEmit: { Done: () => Message.Verified() },
                  }),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide(Verify.layer));
