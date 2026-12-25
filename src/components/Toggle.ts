/** A switch that acts at once. What it did can be taken back for a while. */
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { BareCheck, BareSwitch, Check, Switch } from "./Control.ts";
import { explain, Failure } from "./Failure.ts";
import { Rights } from "./Rights.ts";
import { told } from "./Toasts.ts";
import { undoable, undone } from "./Undo.ts";
import { Words } from "./Words.ts";

export const make = <Subject, SubjectCode, R>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  /** What the server is asked for when it is switched. */
  turn: (subject: Subject, isOn: boolean) => Command.Unmatched<unknown, Failure, R, "Effect">,
) => {
  const Message = UiSchema.TaggedEnum({
    Switched: { isOn: Schema.Boolean },
    Done: { isOn: Schema.Boolean, isBack: Schema.Boolean },
    Failed: { failure: Failure },
    TookBack: {},
    /** How it stands has come from the server anew. */
    Loaded: {},
  });

  return Html.component({
    name,
    props: Schema.Struct({
      subject,
      /** Tells it from all others whose change can be taken back. */
      id: Schema.String,
      isOn: Schema.Boolean,
      /**
       * Whoever may not change it sees how it stands all the same. That is so for all who may not do what is usual on
       * the page, unless something else decides about it.
       */
      isOff: Schema.optionalKey(Schema.Boolean),
      label: Schema.String,
      about: Schema.optionalKey(Schema.String),
      /** In a row that says what it is, its name is only heard. */
      isBare: Schema.optionalKey(Schema.Boolean),
      /** Something that is done or not has a box that is ticked, in front of what it is. */
      isBox: Schema.optionalKey(Schema.Boolean),
      /** What is told once it was switched. */
      told: Schema.Struct({ on: Schema.String, off: Schema.String }),
    }),
    model: Schema.Struct({
      /** What was switched, until the server has it. */
      wished: Schema.NullOr(Schema.Boolean),
      underway: Schema.Int,
    }),
    message: Message,
    reads: { words: Words, rights: Rights },
  }).make({
    init: () => ({ wished: null, underway: 0 }),
    onPropsChange: ({ isOn }, before) => (isOn === before.isOn ? undefined : Message.Loaded()),
    update: ($, message) => {
      const { model } = $;
      const { words } = $.reads;
      const switched = (isOn: boolean, isBack: boolean) =>
        $.set({ wished: isOn, underway: model.underway + 1 }).run(
          turn($.props.subject, isOn).pipe(
            Command.match({
              onSuccess: () => Message.Done({ isOn, isBack }),
              onFailure: (failure) => Message.Failed({ failure }),
            }),
          ),
        );
      const underway = model.underway - 1;
      return Message.match(message, {
        Switched: ({ isOn }) => switched(isOn, false),
        Done: ({ isBack, isOn }) =>
          $.set({ ...model, underway }).send(
            ToastProvider,
            isBack
              ? told(words.messages.common.undone)
              : undoable(words, $.props.id, isOn ? $.props.told.on : $.props.told.off),
          ),
        Failed: ({ failure }) => $.set({ wished: null, underway }).send(ToastProvider, told(explain(failure, words))),
        TookBack: () => switched(!(model.wished ?? $.props.isOn), true),
        // What was asked for before a later press comes in after it, and is no longer what is wished.
        Loaded: () => (model.underway === 0 && $.props.isOn === model.wished ? { ...model, wished: null } : model),
      });
    },
    subscriptions: ({ props }) => [undone(props.id, () => Message.TookBack())],
    view: (h, { wished }) => {
      const { about, isBare = false, isBox = false, isOff = !h.reads.rights.may(), isOn, label } = h.props;
      return (isBox ? (isBare ? BareCheck : Check) : isBare ? BareSwitch : Switch)(h, {
        label,
        about,
        isChecked: wished ?? isOn,
        isOff,
        onToggle: (next) => Message.Switched({ isOn: next }),
      });
    },
  });
};
