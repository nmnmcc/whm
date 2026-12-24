/** Asks whoever wrote a ticket how good the help was, once it is closed: of everybody who has answered, and in their own words. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Answers from "#components/Answers";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { AdminId } from "#domain/Ids";
import { OpinionView, Rating } from "#domain/Support";
import { Notes } from "#domain/Text";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { either, Reference } from "./Reference.ts";

class JudgeAsCustomer extends UiHttpApi.CommandService<JudgeAsCustomer>()("customer/JudgeAsCustomer", {
  ...commands,
  group: "tickets",
  endpoint: "judge",
}) {}
class JudgeAsGuest extends UiHttpApi.CommandService<JudgeAsGuest>()("customer/JudgeAsGuest", {
  ...commands,
  group: "guestTickets",
  endpoint: "judge",
}) {}
const Judge = either(JudgeAsCustomer, JudgeAsGuest);

const Score = Answers.make("Score", Schema.Struct({ ticket: Reference, adminId: AdminId }), {
  answer: Rating,
  command: Judge,
  args: ({ adminId, ticket: { key, number } }, score) => ({
    key,
    args: { params: { number }, payload: { scores: [{ adminId, score }] } },
  }),
});

const CommentForm = Form.about("CommentForm", Reference, {
  input: Schema.Struct({ comment: Notes }),
  command: Judge,
  args: (payload, { key, number }) => ({ key, args: { params: { number }, payload } }),
});

export const Opinion = Html.component({
  name: "Opinion",
  props: Schema.Struct({ ticket: Reference, opinion: OpinionView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { rating } = words.messages.vocabulary;
      const {
        opinion: { comment, scores },
        ticket,
      } = h.props;
      return Part(
        h,
        { title: texts.support.tickets.rating },
        ...Array.map(scores, ({ adminId, name, score }) =>
          h.div
            .key(adminId)
            .class("field")
            .children(
              h.span.class("field-label").children(name),
              Score(h, {
                props: {
                  subject: { ticket, adminId },
                  label: name,
                  given: score,
                  answers: Array.map(Rating.literals, (value) => ({ value, label: rating[value] })),
                },
              }),
            ),
        ),
        CommentForm(h, {
          props: { subject: ticket, initial: { comment } },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.area(fields.cell("comment"), { label: texts.support.ticket.comment, rows: 4 }),
              fields.save("side"),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([JudgeAsCustomer.layer, JudgeAsGuest.layer]));
