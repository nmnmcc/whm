/** What is told for a moment at the edge of the window, so that nothing on the page moves. */
import { Array, Duration } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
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

/** A page together with what is told on it. */
export const Telling = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  { close: closing, notifications }: Pick<Wording["messages"]["common"], "close" | "notifications">,
  /** Hears of the button in what is told. Without it nothing on the page can be taken back, and there is no button. */
  onAction: ((id: string) => M) | null,
  children: () => C,
) =>
  ToastProvider(h, {
    props: { limit: 1, swipeDirections: ["down", "right"] },
    view: ({ action, close, root, title, toasts, viewport }) =>
      h.div.children(
        ...children(),
        viewport(h.div.class("toasts").attr("aria-label", notifications)).children(
          ...Array.map(toasts, (toast) =>
            root({ element: h.div.class("toast"), toast }).children(
              title({ element: h.p, toast }).children(toast.title),
              toast.description !== undefined &&
                onAction !== null &&
                action({ element: h.button.class("toast-action"), toast })
                  .on("click", () => onAction(toast.id))
                  .children(toast.description),
              close({ element: IconButton(h, { icon: "close", label: closing, isBare: true }), toast }),
            ),
          ),
        ),
      ),
  });
