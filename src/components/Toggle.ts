/** A switch that acts at once. What it did can be taken back for a while. */
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import type { Need } from "#domain/Permission";

import { BareCheck, BareSwitch, Check, Switch } from "./Control.ts";
import { explain, Failure } from "./Failure.ts";
import { GoingOn } from "./GoingOn.ts";
import { pursued, Purpose } from "./Purpose.ts";
import { Rights } from "./Rights.ts";
import { told } from "./Toasts.ts";
import { undoable, undone } from "./Undo.ts";
import * as Wish from "./Wish.ts";
import { Words } from "./Words.ts";

const Change = Schema.Struct({ isOn: Schema.optionalKey(Schema.Boolean) });

export const make = <Subject, SubjectCode, R>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  /** What the server is asked for when it is switched. */
  turn: (subject: Subject, isOn: boolean) => Command.Unmatched<unknown, Failure, R, "Effect">,
  /** What one has to be allowed to do for it, if that is not what is usual on the page. */
  needs?: Need,
) => {
  const Message = UiSchema.TaggedEnum({
    Switched: { isOn: Schema.Boolean },
    Done: { isOn: Schema.Boolean, isBack: Schema.Boolean },
    Failed: { change: Change, before: Change, failure: Failure },
    TookBack: {},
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
    model: Wish.Wish(Change),
    message: Message,
    reads: { words: Words, rights: Rights, going: GoingOn },
  }).make({
    init: () => Wish.none,
    update: ($, message) => {
      const { model } = $;
      const { going, words } = $.reads;
      const now = { isOn: $.props.isOn };
      const switched = (isOn: boolean, isBack: boolean) => {
        const change = { isOn };
        const wish = Wish.wished(now, model, going, change);
        return $.set(wish)
          .send(Purpose, pursued($.props.label, $.props.about))
          .run(
            turn($.props.subject, isOn).pipe(
              Command.match({
                onSuccess: () => Message.Done({ isOn, isBack }),
                onFailure: (failure) => Message.Failed({ change, before: wish.before, failure }),
              }),
            ),
          );
      };
      return Message.match(message, {
        Switched: ({ isOn }) => switched(isOn, false),
        Done: ({ isBack, isOn }) =>
          $.set(Wish.granted(model, going)).send(
            ToastProvider,
            isBack
              ? told(words.messages.common.undone)
              : undoable(words, $.props.id, isOn ? $.props.told.on : $.props.told.off),
          ),
        Failed: ({ before, change, failure }) =>
          $.set(Wish.refused(model, going, change, before)).send(ToastProvider, told(explain(failure, words))),
        TookBack: () => switched(!Wish.shown(now, model, going).isOn, true),
      });
    },
    subscriptions: ({ props }) => [undone(props.id, () => Message.TookBack())],
    view: (h, wish) => {
      const { going, rights } = h.reads;
      const {
        about,
        isBare = false,
        isBox = false,
        isOff = !rights.may(needs) || rights.looksOnly,
        isOn,
        label,
      } = h.props;
      return (isBox ? (isBare ? BareCheck : Check) : isBare ? BareSwitch : Switch)(h, {
        label,
        about,
        isChecked: Wish.shown({ isOn }, wish, going).isOn,
        isOff,
        onToggle: (next) => Message.Switched({ isOn: next }),
      });
    },
  });
};
