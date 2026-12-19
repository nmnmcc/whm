/** A button that does one thing at the server. What cannot be taken back is asked for once more before. */
import { Predicate, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { AlertDialog } from "effect/ui/kit";

import { Failure } from "./Failure.ts";
import type { Sender } from "./Form.ts";
import { done, failed, idle, Outcome, pending, Submission } from "./Submission.ts";
import { Words } from "./Words.ts";

const classes = {
  primary: "button button-primary",
  usual: "button",
  bad: "button button-bad",
  /** Within a line of a list. */
  plain: "button button-plain",
};

const Look = Schema.Literals(["primary", "usual", "bad", "plain"]);

/** What people are asked before it is done, and what follows from it. */
const Doubt = Schema.Struct({ question: Schema.String, consequence: Schema.String });

export const make = <Subject, SubjectCode, Args, Sent, R>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  { args, command }: { readonly command: Sender<Args, Sent, R>; readonly args: (subject: Subject) => Args },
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
      /** What is said once it was done, unless the page shows that by itself. */
      success: Schema.optionalKey(Schema.String),
    }),
    model: Schema.Struct({ isOpen: Schema.Boolean, submission: Submission }),
    message: Message,
    events: Events,
    reads: { words: Words },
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
        Done: ({ result }) =>
          $.set({ isOpen: false, submission: $.props.success === undefined ? idle : done }).emit(
            Events.Done({ result }),
          ),
        Failed: ({ failure }) => ({ isOpen: false, submission: failed(failure) }),
      }),
    view: (h, { isOpen, submission }) => {
      const { doubt, label, look = "usual", success } = h.props;
      const { words } = h.reads;
      const isBusy = submission._tag === "Pending" ? "true" : undefined;
      const button = h.button
        .class(classes[look])
        .attrs({ type: "button", "aria-disabled": isBusy, "aria-busy": isBusy });
      const outcome = Outcome(h, words, submission, success);
      if (Predicate.isUndefined(doubt)) {
        return h.div.class("action").children(button.on("click", Message.Pressed()).children(label), outcome);
      }
      return AlertDialog(h, {
        props: { open: isOpen },
        onEmit: {
          RequestedOpen: () => Message.Opened(),
          RequestedClose: () => Message.Closed(),
          Settled: () => undefined,
        },
        view: (dialog) =>
          h.div.class("action").children(
            dialog.trigger(button).children(label),
            outcome,
            dialog.portal(h.div)?.children(
              dialog.backdrop(h.div.class("backdrop")),
              dialog.viewport(h.div.class("viewport")).children(
                dialog.popup(h.div.class("dialog stack")).children(
                  dialog.title(h.h2).children(doubt.question),
                  dialog.description(h.p).children(doubt.consequence),
                  h.div.class("row").children(
                    h.button
                      .class(look === "plain" ? classes.bad : classes[look])
                      .attr("type", "button")
                      .on("click", Message.Pressed())
                      .children(label),
                    dialog
                      .initialFocus(dialog.close(h.button.class(classes.usual)))
                      .children(words.messages.common.back),
                  ),
                ),
              ),
            ),
          ),
      });
    },
  });
};
