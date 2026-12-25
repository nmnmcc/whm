/** The part of the address behind the question mark, which says what a page shows of its list and what is open in front of it. */
import { Effect, Option, Predicate, Record, Schema } from "effect";
import { UrlParams } from "effect/http";
import { Command, Router } from "effect/ui";

import type { Preference } from "#domain/Preferences";

/** What the route of the page reads there once it says something else. Only the route knows what stands for a number. */
const readAs = (router: Router.Router, patch: Readonly<Record<string, string | undefined>>) => {
  const { route, url } = router.location();
  const said = Record.fromEntries(new URL(url, "http://localhost").searchParams);
  return router.routes.parse(`${router.routes.printPath(route)}?${UrlParams.toString({ ...said, ...patch })}`).pipe(
    Option.filter(Predicate.hasProperty("search")),
    Option.map(({ search }) => search),
    Option.filter(Predicate.isObject),
    Option.map((search) =>
      Record.map(patch, (_, name): unknown => (Predicate.hasProperty(search, name) ? search[name] : undefined)),
    ),
  );
};

/** What a link can choose for all pages. The server remembers it. */
export const Lasting = Schema.Literals([
  "language",
  "currency",
  "country",
  "prices",
]) satisfies Schema.Schema<Preference>;
export type Lasting = typeof Lasting.Type;

/** The address of a page with such a choice. */
export const choosing = (path: string, choice: Lasting, value: string): string => {
  const url = new URL(path, "https://here.invalid");
  url.searchParams.set(choice, value);
  return `${url.pathname}${url.search}`;
};

/** Loads the page once more with such a choice, as what the server says of the reader is on every page. */
export class Choose extends Command.Service<Choose>()("Choose", {
  args: { choice: Lasting, value: Schema.String },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      (router) =>
        ({ choice, value }) =>
          Effect.asVoid(router.load(choosing(router.location().url, choice, value))),
    ),
  );
}

/**
 * Changes some of it and leaves the rest. The page stays the same one: its
 * focus, what is typed in it and how far it was scrolled.
 */
export class PatchAddress extends Command.Service<PatchAddress>()("PatchAddress", {
  args: {
    /** What it says then, as it is written there. What is undefined goes away. */
    patch: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
    /** Whether one can go back to how it was. */
    isStep: Schema.Boolean,
  },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      (router) =>
        ({ isStep, patch }) =>
          Option.match(readAs(router, patch), {
            onNone: () => Effect.void,
            onSome: (read) =>
              Effect.asVoid(
                router.patchSearch(router.location().route, read, { history: isStep ? "push" : "replace" }),
              ),
          }),
    ),
  );
}
