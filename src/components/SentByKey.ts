/**
 * Whoever writes sends without a way to the button. An event stops at the
 * innermost element that listens for it, and many fields have keys of their
 * own. So the form listens itself, and gets what no field in it has used.
 */
import { Effect, Queue, Stream } from "effect";
import { Mount } from "effect/ui";

const sends = (event: KeyboardEvent) =>
  event.key === "Enter" &&
  (event.ctrlKey || event.metaKey) &&
  !(event.altKey || event.shiftKey || event.isComposing || event.repeat || event.defaultPrevented);

export const SentByKey = Mount.makeStream("SentByKey", {}, (form: HTMLFormElement) =>
  Stream.callback<void>((queue) => {
    const pressed = (event: KeyboardEvent) => {
      if (!sends(event)) return;
      event.preventDefault();
      Queue.offerUnsafe(queue, undefined);
    };
    return Effect.acquireRelease(
      Effect.sync(() => form.addEventListener("keydown", pressed)),
      () => Effect.sync(() => form.removeEventListener("keydown", pressed)),
    );
  }),
);
