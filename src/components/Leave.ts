/** Loads another page as a whole, because whoever looks at it is someone else from then on. */
import { Context, Effect, Layer, Ref, String } from "effect";
import { Command, Router } from "effect/ui";

/** A path within this site. An address that someone put into a link may lead elsewhere, and is not followed. */
export const within = (next: string | undefined, usual: string): string => {
  const origin = "https://here.invalid";
  const url = next === undefined ? null : URL.parse(next, origin);
  // A path that begins with two slashes is read as the name of another site, and `/.//host` becomes one.
  return url?.origin === origin ? `${String.replace(/^\/+/, "/")(url.pathname)}${url.search}` : usual;
};

/** The router loads it, as it knows what is not saved yet. The browser would warn of a form that has just been sent. */
export const Leave = { make: ({ to }: { readonly to: string }) => Router.Load.make({ href: to }) };

/** Whether the browser is loading another page. The router does not say so of itself, as it is over then. */
export class Departure extends Context.Service<Departure, Ref.Ref<boolean>>()("wsctl/components/Departure") {
  static readonly layer = Layer.effect(this, Ref.make(false));
}

/**
 * Has the router note it, both when a page is left and when somebody was asked first. These stay its own commands, which
 * wait for the next drawing: by then, a form that was sent has told that nothing is unsaved any more.
 */
export const noting = Layer.unwrap(
  Effect.gen(function* () {
    const router = yield* Router.Router;
    const departure = yield* Departure;
    const noted = (step: Effect.Effect<Router.Outcome>) =>
      Effect.tap(step, (outcome) => Ref.set(departure, outcome === "navigated"));
    return Layer.mergeAll(
      Router.Load.toLayer(({ href }) => noted(router.load(href))),
      Router.Retry.toLayer(({ attempt }) =>
        attempt._tag === "Load" ? noted(router.retry(attempt)) : router.retry(attempt),
      ),
    );
  }),
);

/** Loads the same page for whoever looks at it from then on. */
export const AskAgain = Command.make("AskAgain", {}, () => Effect.sync(() => window.location.reload()));
