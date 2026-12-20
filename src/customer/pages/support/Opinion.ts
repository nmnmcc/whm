/** Asks whoever wrote a ticket how good the help was, once it is closed. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { OpinionInput, OpinionView } from "#domain/Support";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { either, Reference } from "./Reference.ts";
import { stars } from "./Stars.ts";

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

const OpinionForm = Form.about("OpinionForm", Reference, {
  input: OpinionInput,
  command: either(JudgeAsCustomer, JudgeAsGuest),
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
      const { opinion: own } = texts.support.ticket;
      const { common } = words.messages;
      const { opinion, ticket } = h.props;
      const { comment, scores } = opinion;
      return h.section.class("card stack").children(
        h.h2(own.title),
        h.p.class("faint small").children(own.hint),
        OpinionForm(h, {
          props: {
            subject: ticket,
            initial: { comment, scores: Array.map(scores, ({ adminId, score }) => ({ adminId, score })) },
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              ...Array.map(Array.zip(Form.entriesOf(fields.cell("scores")), scores), ([entry, { adminId, name }]) => {
                const score = Form.at(entry, "score");
                const inWords: Form.Cell<string | null, typeof OpinionInput.Encoded> = {
                  path: score.path,
                  value: score.value === null ? null : `${score.value}`,
                  set: (text) => score.set(Option.getOrNull(Array.findFirst(stars, (count) => `${count}` === text))),
                };
                return h.div.key(adminId).children(
                  fields.optionalSelect(inWords, {
                    label: own.score(name),
                    none: own.none,
                    isExpected: true,
                    options: Array.map(stars, (count) => ({
                      value: `${count}`,
                      label: common.conversation.stars(words.format.number(count)),
                    })),
                  }),
                );
              }),
              fields.area(fields.cell("comment"), { label: own.comment, rows: 4 }),
              fields.submit(own.send, own.sent),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([JudgeAsCustomer.layer, JudgeAsGuest.layer]));
