/**
 * The widgets of hCaptcha and Turnstile, which the browser loads from them
 * when the operator has chosen one. hCaptcha shows its puzzle above the page
 * if it has one; Turnstile asks in a dialog only if it is not sure.
 */
import { Effect, Option, Predicate } from "effect";
import { Digest } from "effect/crypto";

import type { CaptchaService, Puzzle } from "#domain/Captcha";

import { type Solver, work } from "./Proving.ts";

/** What both of them offer to a page. */
interface Widgets {
  readonly render: (container: HTMLElement, options: object) => string;
  readonly execute: (id: string) => void;
  readonly remove: (id: string) => void;
}

const isWidgets = (value: unknown): value is Widgets =>
  Predicate.hasProperty(value, "render") &&
  Predicate.isFunction(value.render) &&
  Predicate.hasProperty(value, "execute") &&
  Predicate.isFunction(value.execute) &&
  Predicate.hasProperty(value, "remove") &&
  Predicate.isFunction(value.remove);

const scripts = {
  hcaptcha: { source: "https://js.hcaptcha.com/1/api.js?render=explicit", name: "hcaptcha" },
  turnstile: { source: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit", name: "turnstile" },
} as const;

const found = (service: CaptchaService): Option.Option<Widgets> => {
  const present: unknown = Reflect.get(window, scripts[service].name);
  return isWidgets(present) ? Option.some(present) : Option.none();
};

/** The widgets of a service, whose script is loaded once. */
const loaded = (service: CaptchaService) =>
  Option.match(found(service), {
    onSome: (widgets) => Effect.succeedSome(widgets),
    onNone: () =>
      Effect.callback<Option.Option<Widgets>>((resume) => {
        const script = document.createElement("script");
        script.src = scripts[service].source;
        script.async = true;
        script.addEventListener("load", () => resume(Effect.succeed(found(service))));
        script.addEventListener("error", () => resume(Effect.succeedNone));
        document.head.append(script);
      }),
  });

/** The texts of the dialog in which Turnstile asks. */
export interface Said {
  readonly confirmPerson: string;
  readonly close: string;
}

/** The token of the widget, or none if it failed or was closed. */
const tokenOf = (service: CaptchaService, siteKey: string, widgets: Widgets, said: Said) =>
  Effect.callback<Option.Option<string>>((resume) => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", said.confirmPerson);
    const container = document.createElement("div");
    // Escape does not reach the dialog while the frame of the service has the focus.
    const closing = document.createElement("button");
    closing.type = "button";
    closing.textContent = said.close;
    dialog.append(container, closing);
    document.body.append(dialog);
    const end = (token: Option.Option<string>) => {
      if (!dialog.isConnected) return;
      dialog.remove();
      widgets.remove(id);
      resume(Effect.succeed(token));
    };
    const told = {
      sitekey: siteKey,
      callback: (token: string) => end(Option.some(token)),
      "error-callback": () => end(Option.none()),
      "expired-callback": () => end(Option.none()),
    };
    const id = widgets.render(
      container,
      service === "hcaptcha"
        ? { ...told, size: "invisible", "close-callback": () => end(Option.none()) }
        : {
            ...told,
            appearance: "interaction-only",
            execution: "execute",
            "before-interactive-callback": () => dialog.showModal(),
          },
    );
    dialog.addEventListener("close", () => end(Option.none()));
    closing.addEventListener("click", () => end(Option.none()));
    widgets.execute(id);
  });

/** Solves the puzzle of wsctl, or has the widget of the service solved. */
export const solver = (said: Said) =>
  Effect.map(
    Digest.Digest,
    (digest): Solver =>
      (puzzle: Puzzle) =>
        puzzle._tag === "Work"
          ? Effect.asSome(work(digest)(puzzle))
          : Effect.flatMap(loaded(puzzle.service), (widgets) =>
              Option.match(widgets, {
                onNone: () => Effect.succeedNone,
                onSome: (present) => tokenOf(puzzle.service, puzzle.siteKey, present, said),
              }),
            ),
  );
