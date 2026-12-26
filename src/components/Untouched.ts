/** Has the browser forget that somebody was in the controls of a form, once what they held is sent and gone. */
import { Array, Effect, Function, Option } from "effect";
import { Command, Component, Renderer } from "effect/ui";

/** Puts back into a control what it holds now. */
const keeping = (control: Element): (() => void) => {
  if (control instanceof HTMLInputElement && control.matches("[type=checkbox], [type=radio]")) {
    const { checked } = control;
    return () => {
      control.checked = checked;
    };
  }
  if (
    control instanceof HTMLInputElement ||
    control instanceof HTMLSelectElement ||
    control instanceof HTMLTextAreaElement
  ) {
    const { value } = control;
    return () => {
      control.value = value;
    };
  }
  return Function.constVoid;
};

/**
 * A browser marks what is blank and may not be left so as wrong once somebody was there. In a form that is blank again
 * because it was sent, nobody has come back to it yet.
 */
export const Untouch = Command.make("Untouch", { args: { form: Renderer.Ref } }, ({ form }) =>
  Renderer.Refs.use((refs) => refs.lookup(form)).pipe(
    Effect.map(
      Option.map((found) => {
        // Where there is no browser, nothing is marked.
        if (!("HTMLFormElement" in globalThis) || !(found instanceof HTMLFormElement)) return;
        const controls = Array.map(Array.fromIterable(found.elements), keeping);
        found.reset();
        Array.forEach(controls, (put) => put());
      }),
    ),
    Effect.as(Component.noop),
  ),
);
