/** A button that does one thing at the server. What cannot be taken back is asked for once more before. */
import { Predicate, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import type { Need } from "#domain/Permission";

import { Button, IconButton, Look, SwitchButton } from "./Button.ts";
import { Doubt, Doubting } from "./Doubt.ts";
import { Failure } from "./Failure.ts";
import type { Sender } from "./Form.ts";
import { GoingOn, goneTo } from "./GoingOn.ts";
import { IconName } from "./Icon.ts";
import { pursued, Purpose } from "./Purpose.ts";
import { Rights } from "./Rights.ts";
import { done, failed, idle, Outcome, pending, Submission } from "./Submission.ts";
import { told } from "./Toasts.ts";
import { Words } from "./Words.ts";

export const make = <Subject, SubjectCode, Args, Sent, R>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  {
    args,
    backTo,
    command,
    needs,
  }: {
    readonly command: Sender<Args, Sent, R>;
    readonly args: (subject: Subject) => Args;
    /** What it needs, if that is not what is usual on the page. Who may not do it does not see the button. */
    readonly needs?: Need | undefined;
    /**
     * Where to go on once the subject is gone, if the page is about it: the list of such things, or what has taken its
     * place.
     */
    readonly backTo?: (subject: Subject, result: Sent) => string;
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
      icon: Schema.optionalKey(IconName),
      /** In a row that says what it is about, its icon is enough, and its label is only heard. */
      isBare: Schema.optionalKey(Schema.Boolean),
      /** It switches something that is on or off now. Its label says what that is. */
      isOn: Schema.optionalKey(Schema.Boolean),
      /** Nothing can be done with it now. */
      isOff: Schema.optionalKey(Schema.Boolean),
      doubt: Schema.optionalKey(Doubt),
      /** What or whom it is about, where it is done only once somebody has shown again who they are, and no question names it. */
      object: Schema.optionalKey(Schema.String),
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
        Pressed: () => {
          if ($.model.submission._tag === "Pending") return $.model;
          const { doubt, label, object, subject: whom } = $.props;
          return $.set({ isOpen: false, submission: pending })
            .send(Purpose, pursued(doubt?.question ?? label, object))
            .run(
              command.make(args(whom)).pipe(
                Command.match({
                  onSuccess: (result) => Message.Done({ result }),
                  onFailure: (failure) => Message.Failed({ failure }),
                }),
              ),
            );
        },
        Done: ({ result }) => {
          const { success } = $.props;
          const next = $.set({ isOpen: false, submission: done }).emit(Events.Done({ result }));
          const said = success === undefined ? next : next.send(ToastProvider, told(success));
          return backTo === undefined ? said : said.send(GoingOn, goneTo(backTo($.props.subject, result)));
        },
        Failed: ({ failure }) => ({ isOpen: false, submission: failed(failure) }),
      }),
    view: (h, { isOpen, submission }) => {
      const { doubt, icon, isBare = false, isOff = false, isOn, label, look = "side" } = h.props;
      const { rights, words } = h.reads;
      if (!rights.may(needs)) return h.span.attr("hidden", "");
      const press = {
        label,
        isBusy: submission._tag === "Pending",
        isOff: isOff || rights.looksOnly,
        onPress: Predicate.isUndefined(doubt) ? Message.Pressed() : Message.Opened(),
      };
      const trigger =
        isOn !== undefined
          ? SwitchButton(h, { ...press, isOn })
          : isBare && icon !== undefined
            ? IconButton(h, { ...press, icon, isBare })
            : Button(h, { ...press, look, icon });
      return h.div.class("action").children(
        trigger,
        Outcome(h, words, submission),
        Predicate.isNotUndefined(doubt) &&
          Doubting(h, words, {
            doubt,
            isOpen,
            // Within a line of a list, a button does not say so itself.
            isBad: look === "bad" || look === "text",
            label,
            onClosed: Message.Closed(),
            onConfirmed: Message.Pressed(),
          }),
      );
    },
  });
};
