/** A button that does one thing at the server. What cannot be taken back is asked for once more before. */
import { Button } from "@nmnmcc/material/Button";
import { Predicate, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import type { Need } from "#domain/Permission";

import { Doubt, Doubting } from "./Doubt.ts";
import { Failure } from "./Failure.ts";
import type { Sender } from "./Form.ts";
import { Rights } from "./Rights.ts";
import { busy, done, failed, idle, Outcome, pending, Submission, told } from "./Submission.ts";
import { Words } from "./Words.ts";

/** How each look is drawn. What destroys something is in the colour of errors. */
export const looks = {
  primary: { color: "filled" },
  usual: { color: "outlined" },
  bad: { color: "outlined" },
  /** Within a line of a list. */
  plain: { color: "text", size: "extraSmall" },
  /** Where there is nothing yet, to the first one. */
  first: { color: "tonal" },
} as const;

export const Look = Schema.Literals(["primary", "usual", "bad", "plain", "first"]);

export const make = <Subject, SubjectCode, Args, Sent, R>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  {
    args,
    command,
    needs,
  }: {
    readonly command: Sender<Args, Sent, R>;
    readonly args: (subject: Subject) => Args;
    /** What it needs, if that is not what is usual on the page. Who may not do it does not see the button. */
    readonly needs?: Need | undefined;
  },
) => {
  const Message = UiSchema.TaggedEnum({
    Opened: {},
    Closed: {},
    Pressed: {},
    Done: { result: command.success },
    Failed: { failure: Failure },
  });
  const Events = UiSchema.TaggedEnum({ Done: { result: command.success } });

  return Html.component({
    name,
    props: Schema.Struct({
      subject,
      label: Schema.String,
      look: Schema.optionalKey(Look),
      doubt: Schema.optionalKey(Doubt),
      /** What is told once it was done, unless the page shows that by itself. */
      success: Schema.optionalKey(Schema.String),
    }),
    model: Schema.Struct({ isOpen: Schema.Boolean, submission: Submission }),
    message: Message,
    events: Events,
    reads: { words: Words, rights: Rights },
  }).make({
    init: () => ({ isOpen: false, submission: idle }),
    update: ($, message) =>
      Message.match(message, {
        Opened: () => ({ isOpen: true, submission: idle }),
        Closed: () => ({ ...$.model, isOpen: false }),
        Pressed: () =>
          $.model.submission._tag === "Pending"
            ? $.model
            : $.set({ isOpen: false, submission: pending }).run(
                command.make(args($.props.subject)).pipe(
                  Command.match({
                    onSuccess: (result) => Message.Done({ result }),
                    onFailure: (failure) => Message.Failed({ failure }),
                  }),
                ),
              ),
        Done: ({ result }) => {
          const { success } = $.props;
          const next = $.set({ isOpen: false, submission: done }).emit(Events.Done({ result }));
          return success === undefined ? next : next.send(ToastProvider, told(success));
        },
        Failed: ({ failure }) => ({ isOpen: false, submission: failed(failure) }),
      }),
    view: (h, { isOpen, submission }) => {
      const { doubt, label, look = "usual" } = h.props;
      const { rights, words } = h.reads;
      if (!rights.may(needs)) return h.span.attr("hidden", "");
      const trigger = Button(h, {
        label,
        ...looks[look],
        disabled: submission._tag === "Pending",
        softDisabled: true,
        onPress: Predicate.isUndefined(doubt) ? Message.Pressed() : Message.Opened(),
      }).attr("aria-busy", busy(submission));
      return h.div.class("action", look === "bad" && "danger").children(
        trigger,
        Outcome(h, words, submission),
        Predicate.isNotUndefined(doubt) &&
          Doubting(h, words, {
            doubt,
            isOpen,
            isBad: look === "bad" || look === "plain",
            label,
            onClosed: Message.Closed(),
            onConfirmed: Message.Pressed(),
          }),
      );
    },
  });
};
