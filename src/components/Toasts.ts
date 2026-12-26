/** What is told for a moment at the edge of the window, so that nothing on the page moves. */
import { Array, Duration, Option, Schema } from "effect";
import { UiSchema, type View } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { ToastProvider, type ToastRequest } from "effect/ui/kit";

import { IconButton } from "./Button.ts";
import type { Wording } from "./Words.ts";

/** In milliseconds. What can be taken back stays long enough to be read and reached. */
const durations = { usual: 5000, long: 10_000 };

/** The same text takes the place of itself. */
export const told = (text: string) =>
  ({ _tag: "RequestedAdd", toast: { id: text, title: text, timeout: durations.usual } }) satisfies ToastRequest;

/** Tells something with a button. What is told next of the same thing takes its place. */
export const offering = (id: string, text: string, action: string, lasts = Duration.millis(durations.long)) =>
  ({
    _tag: "RequestedAdd",
    toast: { id, title: text, description: action, timeout: Duration.toMillis(lasts) },
  }) satisfies ToastRequest;

const undo = "undo";

/** Tells what was done, with a button that takes it back, and for staff a key. */
export const reversible = (...offered: Parameters<typeof offering>) => {
  const { _tag, toast } = offering(...offered);
  return { _tag, toast: { ...toast, type: undo } } satisfies ToastRequest;
};

const Message = UiSchema.TaggedEnum({ Pressed: { id: Schema.String } });

/** Everything that is told, with one key for all of it that takes back what is seen of it, wherever the focus is. */
const Undoable = Html.component({
  name: "Undoable",
  /** What the key takes back now. */
  props: Schema.Struct({ id: Schema.NullOr(Schema.String) }),
  model: Schema.Null,
  message: Message,
  events: Message,
  slots: ["told"],
}).make({
  init: () => null,
  update: { Pressed: ($, pressed) => $.emit(pressed) },
  subscriptions: ({ props: { id } }) => [
    id !== null && HtmlSubscription.keySequences([{ key: "z", message: Message.Pressed({ id }) }]),
  ],
  view: (h) => h.div.children(h.slots.told),
});

/** How somebody takes back what is told. */
export interface TakingBack<M> {
  readonly pressed: (id: string) => M;
  /** Whether a key does the same as the button, wherever the focus is. Only staff have such keys, and a list of them. */
  readonly hasKey: boolean;
}

/** A page together with what is told on it. */
export const Telling = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { close: closing, notifications }: Pick<Wording["messages"]["common"], "close" | "notifications">,
  /** Without it nothing on the page can be taken back, and there is no button in what is told. */
  takingBack: TakingBack<M> | null,
  children: () => C,
) =>
  ToastProvider(h, {
    props: { limit: 1, swipeDirections: ["down", "right"] },
    view: ({ action, close, root, title, toasts, viewport }) => {
      const all = viewport(h.div.class("toasts").attr("aria-label", notifications)).children(
        ...Array.map(toasts, (toast) =>
          root({ element: h.div.class("toast"), toast }).children(
            title({ element: h.p, toast }).children(toast.title),
            toast.description !== undefined &&
              takingBack !== null &&
              action({ element: h.button.class("toast-action"), toast })
                .on("click", () => takingBack.pressed(toast.id))
                .children(
                  toast.description,
                  takingBack.hasKey && toast.type === undo && h.kbd.attr("aria-hidden", "true").children("Z"),
                ),
            close({ element: IconButton(h, { icon: "close", label: closing, isBare: true }), toast }),
          ),
        ),
      );
      // The others wait behind it, or are on their way out.
      const seen = Array.findFirst(
        toasts,
        ({ limited, transitionStatus }) => !limited && transitionStatus !== "ending",
      );
      const id = Option.match(seen, { onNone: () => null, onSome: (toast) => (toast.type === undo ? toast.id : null) });
      return h.div.children(
        ...children(),
        takingBack?.hasKey === true
          ? Undoable(h, {
              props: { id },
              onEmit: { Pressed: (pressed) => takingBack.pressed(pressed.id) },
              slots: { told: all },
            })
          : all,
      );
    },
  });
