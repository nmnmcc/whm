/** Asks a person to confirm their address, and sends them the link for it once more. */
import { Icon } from "@nmnmcc/material/Icon";
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import type { CustomerVisit } from "#domain/Site";

import { commands } from "./Client.ts";
import { Texts } from "./Texts.ts";

/** Whether someone has signed in, but has not confirmed their address yet. */
export const hasUnconfirmedAddress = ({ person }: Pick<CustomerVisit, "person">): boolean =>
  person !== null && !person.isVerified;

class AskForLink extends UiHttpApi.CommandService<AskForLink>()("customer/AskForLink", {
  ...commands,
  group: "self",
  endpoint: "requestVerification",
}) {}
const SendAgain = Action.make("SendAgain", Schema.Null, { command: AskForLink, args: () => ({}) });

const Message = UiSchema.TaggedEnum({ Sent: {} });

export const UnconfirmedAddress = Html.component({
  name: "UnconfirmedAddress",
  props: Schema.Struct({}),
  model: Schema.Struct({ hasSentLink: Schema.Boolean }),
  message: Message,
  reads: { texts: Texts },
})
  .make({
    init: () => ({ hasSentLink: false }),
    update: { Sent: () => ({ hasSentLink: true }) },
    view: (h, { hasSentLink }) => {
      const { frame } = h.reads.texts;
      return h.div
        .class("notice notice-warn")
        .attr("role", "status")
        .children(
          Icon(h, "mark_email_unread"),
          h.p(hasSentLink ? frame.sent : frame.unverified),
          !hasSentLink &&
            SendAgain(h, {
              props: { subject: null, label: frame.sendAgain },
              onEmit: { Done: () => Message.Sent() },
            }),
        );
    },
  })
  .pipe(Component.provide(AskForLink.layer));
