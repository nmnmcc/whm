/** The part of the address behind the question mark, which says what a page shows of its list and what is open in front of it. */
import { Effect, Option, Predicate, Record, Schema } from "effect";
import { UrlParams } from "effect/http";
import { Command, Router } from "effect/ui";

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
