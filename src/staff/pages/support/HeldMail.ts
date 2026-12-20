/** What staff can do about a mail from someone who has no part in the ticket, and about its sender. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Words } from "#components/Words";
import { TicketId, TicketReplyId } from "#domain/Ids";
import { Admission } from "#domain/Support";
import { Email } from "#domain/Text";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { AddMailFilter } from "./Desk.ts";

class Admit extends UiHttpApi.CommandService<Admit>()("staff/AdmitMail", {
  ...commands,
  group: "staffTickets",
  endpoint: "admit",
}) {}
class Dismiss extends UiHttpApi.CommandService<Dismiss>()("staff/DismissMail", {
  ...commands,
  group: "staffTickets",
  endpoint: "dismissMail",
}) {}

const Held = Schema.Struct({ id: TicketId, reply: TicketReplyId });

const AdmitButton = Action.make("AdmitButton", Schema.Struct({ mail: Held, admission: Admission }), {
  command: Admit,
  args: ({ admission, mail }) => ({ params: mail, payload: admission }),
});
const DismissButton = Action.make("DismissButton", Held, {
  command: Dismiss,
  args: (params) => ({ params }),
});
const Block = Action.make("BlockButton", Email, {
  command: AddMailFilter,
  args: (value) => ({ payload: { kind: "sender" as const, value } }),
});

/** Takes no more mails from an address. */
export const BlockButton = Html.component({
  name: "BlockSender",
  props: Schema.Struct({ sender: Email }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { block } = h.reads.texts.support.ticket;
      const { sender } = h.props;
      return Block(h, {
        props: {
          subject: sender,
          label: block.label,
          look: "plain",
          doubt: { question: block.question(sender), consequence: block.consequence },
          success: block.blocked,
        },
      });
    },
  })
  .pipe(Component.provide(AddMailFilter.layer));

export const HeldMail = Html.component({
  name: "HeldMail",
  props: Schema.Struct({ mail: Held, sender: Schema.NullOr(Email) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { held } = h.reads.texts.support.ticket;
      const { mail, sender } = h.props;
      return h.div.class("stack").children(
        h.p.class("small").children(held.about),
        h.div.class("row").children(
          AdmitButton(h, {
            key: "admit",
            props: { subject: { mail, admission: { copies: false } }, label: held.admit },
          }),
          AdmitButton(h, {
            key: "copies",
            props: { subject: { mail, admission: { copies: true } }, label: held.admitWithCopies },
          }),
          DismissButton(h, {
            props: {
              subject: mail,
              label: held.dismiss,
              look: "plain",
              doubt: { question: held.question, consequence: held.consequence },
            },
          }),
          sender !== null && BlockButton(h, { props: { sender } }),
        ),
      );
    },
  })
  .pipe(Component.provide([Admit.layer, Dismiss.layer]));
