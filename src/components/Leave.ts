/** Loads another page as a whole, because whoever looks at it is someone else from then on. */
import { Effect, Schema } from "effect";
import { Command } from "effect/ui";

/** A path within this site. An address that someone put into a link may lead elsewhere, and is not followed. */
export const within = (next: string | undefined, usual: string): string => {
  const origin = "https://here.invalid";
  const url = next === undefined ? null : URL.parse(next, origin);
  return url?.origin === origin ? `${url.pathname}${url.search}` : usual;
};

export const Leave = Command.make("Leave", { args: { to: Schema.String } }, ({ to }) =>
  Effect.sync(() => window.location.assign(to)),
);
