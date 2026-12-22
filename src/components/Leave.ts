/** Loads another page as a whole, because whoever looks at it is someone else from then on. */
import { Effect, String } from "effect";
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

/** Loads the same page for whoever looks at it from then on. */
export const AskAgain = Command.make("AskAgain", {}, () => Effect.sync(() => window.location.reload()));
