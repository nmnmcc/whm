/** Whether an answer of staff was useful to whoever asked. To press the same again takes it back. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Answers from "#components/Answers";
import { TicketReplyId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { either, Reference } from "./Reference.ts";

class RateAsCustomer extends UiHttpApi.CommandService<RateAsCustomer>()("customer/RateAsCustomer", {
  ...commands,
  group: "tickets",
  endpoint: "rate",
}) {}
class RateAsGuest extends UiHttpApi.CommandService<RateAsGuest>()("customer/RateAsGuest", {
  ...commands,
  group: "guestTickets",
  endpoint: "rate",
}) {}

const About = Schema.Struct({
  ticket: Reference,
  replyId: TicketReplyId,
  isUseful: Schema.NullOr(Schema.Boolean),
});

const Verdict = Answers.make("Verdict", About, {
  answer: Schema.Boolean,
  command: either(RateAsCustomer, RateAsGuest),
  args: ({ isUseful, replyId, ticket: { key, number } }, pressed) => ({
    key,
    args: { params: { number, replyId }, payload: { isUseful: pressed === isUseful ? null : pressed } },
  }),
});

export const Useful = Html.component({
  name: "Useful",
  props: About,
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { ticket: own, tickets } = h.reads.texts.support;
      return Verdict(h, {
        props: {
          subject: h.props,
          label: tickets.rating,
          given: h.props.isUseful,
          answers: [
            { value: true, label: own.useful },
            { value: false, label: own.useless },
          ],
        },
      });
    },
  })
  .pipe(Component.provide([RateAsCustomer.layer, RateAsGuest.layer]));
