/** A question with a few answers side by side, of which one at most is given. An answer counts as soon as it is pressed. */
import { Array, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Failure } from "./Failure.ts";
import type { Sender } from "./Form.ts";
import { pursued, Purpose } from "./Purpose.ts";
import { Rights } from "./Rights.ts";
import { failed, idle, Outcome, pending, Submission } from "./Submission.ts";
import { Words } from "./Words.ts";

export const make = <Answer extends boolean | number | string, Subject, SubjectCode, Args, Sent, R>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  {
    answer,
    args,
    command,
  }: {
    readonly answer: Schema.Codec<Answer>;
    readonly command: Sender<Args, Sent, R>;
    readonly args: (subject: Subject, answer: Answer) => Args;
  },
) => {
  const Message = UiSchema.TaggedEnum({ Pressed: { answer }, Done: {}, Failed: { failure: Failure } });

  return Html.component({
    name,
    props: Schema.Struct({
      subject,
      /** What is asked. */
      label: Schema.String,
      answers: Schema.Array(Schema.Struct({ value: answer, label: Schema.String })),
      /** The answer that was given, if any was. */
      given: Schema.NullOr(answer),
    }),
    model: Schema.Struct({ submission: Submission }),
    message: Message,
    reads: { words: Words, rights: Rights },
  }).make({
    init: () => ({ submission: idle }),
    update: ($, message) =>
      Message.match(message, {
        Pressed: ({ answer: pressed }) =>
          $.model.submission._tag === "Pending"
            ? $.model
            : $.set({ submission: pending })
                .send(Purpose, pursued($.props.label))
                .run(
                  command.make(args($.props.subject, pressed)).pipe(
                    Command.match({
                      onSuccess: () => Message.Done(),
                      onFailure: (failure) => Message.Failed({ failure }),
                    }),
                  ),
                ),
        Done: () => ({ submission: idle }),
        Failed: ({ failure }) => ({ submission: failed(failure) }),
      }),
    view: (h, { submission }) => {
      const { answers, given, label } = h.props;
      const { rights, words } = h.reads;
      if (!rights.may()) return h.span.attr("hidden", "");
      return h.div.class("stack").children(
        h.div
          .class("segments")
          .attrs({ role: "group", "aria-label": label })
          .children(
            ...Array.map(answers, (each) =>
              h.button
                .key(each.label)
                .attrs({
                  type: "button",
                  "aria-pressed": `${each.value === given}`,
                  "aria-disabled": rights.looksOnly ? "true" : undefined,
                })
                .on("click", () => (rights.looksOnly ? undefined : Message.Pressed({ answer: each.value })))
                .children(each.label),
            ),
          ),
        Outcome(h, words, submission),
      );
    },
  });
};
